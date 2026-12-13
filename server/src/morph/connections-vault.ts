import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';

export type ConnectionProvider = 'fish';
export type AuthorizedModule = 'morph-voice';
export interface ConnectionMetadata {
  id: ConnectionProvider; displayName: string; configured: boolean; state: 'not-tested' | 'available' | 'unavailable';
  lastTestAt: string | null; model: string | null; scopes: AuthorizedModule[];
}
interface Config { revision?: string; providers: Partial<Record<ConnectionProvider, { model?: string; scopes: AuthorizedModule[]; lastTestAt?: string; state?: 'available' | 'unavailable'; bootstrapState?: 'imported' | 'suppressed' }>> }
interface Secrets { fish?: string }
interface SecretEnvelope { revision: string; secrets: Secrets }

export interface DpapiProtector {
  protect(plaintext: Buffer): Promise<Buffer>;
  unprotect(ciphertext: Buffer): Promise<Buffer>;
}
export interface ConnectionsVaultOptions { protector?: DpapiProtector }

class WindowsCurrentUserDpapi implements DpapiProtector {
  private async powershell(operation: 'Protect' | 'Unprotect', base64: string): Promise<string> {
    const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($s); $r=[Security.Cryptography.ProtectedData]::${operation}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))`;
    return new Promise((resolve, reject) => {
      const childEnv = { ...process.env };
      delete childEnv.FISH_AUDIO_API_KEY;
      delete childEnv.FISH_API_KEY;
      delete childEnv.GOOGLE_TTS_API_KEY;
      const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, env: childEnv });
      let out = ''; let err = '';
      child.stdout.setEncoding('utf8').on('data', x => { out += x; });
      child.stderr.setEncoding('utf8').on('data', x => { err += x; });
      child.on('error', () => reject(new Error('Required Windows DPAPI operation failed.')));
      child.on('close', code => code === 0 ? resolve(out.trim()) : reject(new Error(`Required Windows DPAPI operation failed (${code}): ${err.slice(0, 200)}`)));
      child.stdin.end(base64);
    });
  }
  async protect(plaintext: Buffer) { return Buffer.from(await this.powershell('Protect', plaintext.toString('base64')), 'base64'); }
  async unprotect(ciphertext: Buffer) { return Buffer.from(await this.powershell('Unprotect', ciphertext.toString('base64')), 'base64'); }
}

/** Deliberately insecure test-only provider. It is unavailable unless Node's test runner set NODE_TEST_CONTEXT. */
export function testOnlyDpapiProtector(options: { fail?: boolean } = {}): DpapiProtector {
  if (!process.env.NODE_TEST_CONTEXT) throw new Error('Test-only DPAPI provider cannot be used outside Node tests.');
  const key = createHash('sha256').update('Dashboard TARS test-only DPAPI provider').digest();
  const marker = Buffer.from('TEST-DPAPI-ONLY-1');
  return {
    async protect(plaintext) {
      if (options.fail) throw new Error('Test-only DPAPI provider failure.');
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return Buffer.concat([marker, nonce, cipher.getAuthTag(), encrypted]);
    },
    async unprotect(ciphertext) {
      if (options.fail || !ciphertext.subarray(0, marker.length).equals(marker)) throw new Error('Test-only DPAPI payload rejected.');
      const nonce = ciphertext.subarray(marker.length, marker.length + 12);
      const tag = ciphertext.subarray(marker.length + 12, marker.length + 28);
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext.subarray(marker.length + 28)), decipher.final()]);
    },
  };
}

/** Current-user Windows DPAPI only. No software encryption or plaintext fallback exists. */
export class ConnectionsVault {
  readonly root: string;
  private readonly configPath: string;
  private readonly secretPath: string;
  private readonly protector: DpapiProtector;
  private config: Config = { providers: {} };
  private secrets: Secrets = {};
  private mutationTail: Promise<unknown> = Promise.resolve();

  private constructor(root: string, protector: DpapiProtector) {
    this.root = root;
    this.configPath = join(root, 'connections.json');
    this.secretPath = join(root, 'connections.dpapi');
    this.protector = protector;
  }

  static async open(root?: string, options: ConnectionsVaultOptions = {}): Promise<ConnectionsVault> {
    const resolvedRoot = root ?? (process.platform === 'win32' && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Dashboard-TARS') : '');
    if (options.protector && !process.env.NODE_TEST_CONTEXT) throw new Error('Custom secret protectors are restricted to Node tests.');
    const protector = options.protector ?? (process.platform === 'win32' ? new WindowsCurrentUserDpapi() : undefined);
    if (!resolvedRoot || !protector || (process.platform !== 'win32' && !options.protector)) throw new Error('Connections vault requires Windows CurrentUser DPAPI.');
    const store = new ConnectionsVault(resolvedRoot, protector);
    await store.secureDirectory();
    await store.secureExistingFile(store.configPath);
    await store.secureExistingFile(store.secretPath);
    const config = await readFile(store.configPath, 'utf8').catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (config) store.config = JSON.parse(config) as Config;
    const encrypted = await readFile(store.secretPath).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (encrypted) {
      const envelope = JSON.parse((await protector.unprotect(encrypted)).toString('utf8')) as SecretEnvelope;
      if (!store.config.revision || store.config.revision !== envelope.revision) throw new Error('Connections vault revision mismatch.');
      store.secrets = envelope.secrets;
    } else if (store.config.revision) throw new Error('Connections vault payload is missing.');
    const probe = Buffer.from('Dashboard TARS DPAPI readiness check');
    if (!(await protector.unprotect(await protector.protect(probe))).equals(probe)) throw new Error('Connections vault protection check failed.');
    await store.importBootstrap();
    return store;
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationTail.then(operation, operation);
    this.mutationTail = result.then(() => undefined, () => undefined);
    return result;
  }

  private async powershell(script: string, input = ''): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
      let out = ''; let err = '';
      child.stdout.setEncoding('utf8').on('data', x => { out += x; });
      child.stderr.setEncoding('utf8').on('data', x => { err += x; });
      child.on('error', () => reject(new Error('Required Windows security operation failed.')));
      child.on('close', code => code === 0 ? resolve(out.trim()) : reject(new Error(`Windows security operation failed (${code}): ${err.slice(0, 200)}`)));
      child.stdin.end(input);
    });
  }

  private async secureDirectory() {
    await mkdir(this.root, { recursive: true });
    if (process.platform !== 'win32') return;
    const sid = await this.powershell("[Console]::Out.Write([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)");
    await this.icacls(this.root, `*${sid}:(OI)(CI)F`);
  }

  private async secureFile(path: string) {
    if (process.platform !== 'win32') return;
    const sid = await this.powershell("[Console]::Out.Write([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)");
    await this.icacls(path, `*${sid}:F`);
  }

  private async secureExistingFile(path: string) {
    const exists = await stat(path).then(() => true).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : Promise.reject(e));
    if (exists) await this.secureFile(path);
  }

  private async icacls(path: string, grant: string) {
    const run = (args: string[]) => new Promise<void>((resolve, reject) => {
      const child = spawn('icacls.exe', args, { windowsHide: true, stdio: 'ignore' });
      child.on('error', () => reject(new Error('Required Windows ACL operation failed.')));
      child.on('close', code => code === 0 ? resolve() : reject(new Error('Required Windows ACL operation failed.')));
    });
    // Reset removes all explicit ACEs using the parent's ACL, then remove that inheritance and grant only this user.
    await run([path, '/reset']);
    await new Promise<void>((resolve, reject) => {
      const child = spawn('icacls.exe', [path, '/inheritance:r', '/grant:r', grant], { windowsHide: true, stdio: 'ignore' });
      child.on('error', () => reject(new Error('Required Windows ACL operation failed.')));
      child.on('close', code => code === 0 ? resolve() : reject(new Error('Required Windows ACL operation failed.')));
    });
  }

  private async persist(config: Config = this.config, secrets: Secrets = this.secrets): Promise<Config> {
    const tempMeta = `${this.configPath}.${randomUUID()}.tmp`;
    const tempSecret = `${this.secretPath}.${randomUUID()}.tmp`;
    const revision = randomUUID();
    const committed = { ...config, revision };
    try {
      const ciphertext = await this.protector.protect(Buffer.from(JSON.stringify({ revision, secrets } satisfies SecretEnvelope), 'utf8'));
      await writeFile(tempMeta, JSON.stringify(committed, null, 2), { flag: 'wx' });
      await this.secureFile(tempMeta);
      await writeFile(tempSecret, ciphertext, { flag: 'wx' });
      await this.secureFile(tempSecret);
      await rename(tempSecret, this.secretPath);
      await rename(tempMeta, this.configPath);
      return committed;
    } finally {
      await import('node:fs/promises').then(fs => Promise.all([fs.rm(tempMeta, { force: true }), fs.rm(tempSecret, { force: true })]));
    }
  }

  private async importBootstrap() {
    const envPath = join(this.root, 'morph.env');
    const exists = await stat(envPath).then(() => true).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : Promise.reject(e));
    if (exists) {
      // Preserve contents and timestamps; remove inherited access before reading the plaintext bootstrap source.
      await this.secureFile(envPath);
    }
    if (this.config.providers.fish?.bootstrapState) return;
    if (!exists) return;
    const source = await readFile(envPath, 'utf8').catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (!source) return;
    const values = new Map<string, string>();
    for (const line of source.split(/\r?\n/)) {
      const m = /^\s*(FISH_API_KEY|FISH_AUDIO_API_KEY)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) values.set(m[1]!, m[2]!.replace(/^(['"])(.*)\1$/, '$2'));
    }
    const key = values.get('FISH_API_KEY') || values.get('FISH_AUDIO_API_KEY');
    if (key && !this.secrets.fish) {
      const secrets = { ...this.secrets, fish: key };
      const current = { ...(this.config.providers.fish ?? { scopes: [] }), bootstrapState: 'imported' as const };
      const config = { ...this.config, providers: { ...this.config.providers, fish: current } };
      const committed = await this.persist(config, secrets);
      this.secrets = secrets;
      this.config = committed;
    }
  }

  list(legacyConfigured = false): { providers: ConnectionMetadata[] } {
    const entry = this.config.providers.fish;
    const legacyAuthorized = Boolean(legacyConfigured && entry?.bootstrapState !== 'suppressed' && entry?.scopes.includes('morph-voice'));
    return { providers: [{ id: 'fish', displayName: 'Fish Audio', configured: Boolean(this.secrets.fish) || legacyAuthorized, state: entry?.state ?? 'not-tested', lastTestAt: entry?.lastTestAt ?? null, model: entry?.model ?? null, scopes: [...(entry?.scopes ?? [])] }] };
  }

  async setSecret(id: string, value: unknown) {
    if (id !== 'fish' || typeof value !== 'string' || value.length < 8 || value.length > 8192) throw new Error('Invalid provider secret.');
    await this.serialize(async () => {
      const secrets = { ...this.secrets, fish: value };
      const config = { ...this.config, providers: { ...this.config.providers, fish: this.config.providers.fish ?? { scopes: [] } } };
      this.config = await this.persist(config, secrets);
      this.secrets = secrets;
    });
  }

  async removeSecret(id: string) {
    if (id !== 'fish') throw new Error('Unknown provider.');
    await this.serialize(async () => {
      const secrets = { ...this.secrets };
      delete secrets.fish;
      const config = { ...this.config, providers: { ...this.config.providers, fish: { ...(this.config.providers.fish ?? { scopes: [] }), bootstrapState: 'suppressed' as const } } };
      this.config = await this.persist(config, secrets);
      this.secrets = secrets;
    });
  }

  async update(id: string, model: unknown, scopes: unknown) {
    if (id !== 'fish' || (model !== null && model !== 's3-pro-free') || !Array.isArray(scopes) || scopes.some(x => x !== 'morph-voice')) throw new Error('Invalid provider settings.');
    await this.serialize(async () => {
      const config = { ...this.config, providers: { ...this.config.providers, fish: { ...this.config.providers.fish, model: model as string | null ?? undefined, scopes: [...new Set(scopes as AuthorizedModule[])] } } };
      this.config = await this.persist(config, this.secrets);
    });
  }

  /** Only a module explicitly granted the provider scope can receive the in-memory secret. */
  secretFor(provider: string, module: string, legacyFallback?: string): string | undefined {
    if (provider !== 'fish' || module !== 'morph-voice' || !this.config.providers.fish?.scopes.includes('morph-voice')) return undefined;
    if (!this.secrets.fish && this.config.providers.fish.bootstrapState === 'suppressed') return undefined;
    return this.secrets.fish ?? legacyFallback;
  }

  modelFor(provider: string, module: string): string | undefined {
    if (provider !== 'fish' || module !== 'morph-voice' || !this.config.providers.fish?.scopes.includes('morph-voice')) return undefined;
    return this.config.providers.fish.model ?? 's3-pro-free';
  }

  async recordTest(available: boolean) {
    await this.serialize(async () => {
      const config: Config = { ...this.config, providers: { ...this.config.providers, fish: { ...this.config.providers.fish, scopes: this.config.providers.fish?.scopes ?? [], state: available ? 'available' : 'unavailable', lastTestAt: new Date().toISOString() } } };
      this.config = await this.persist(config, this.secrets);
    });
  }
}

/** Dashboard bootstrap boundary: an unavailable vault disables secret features without aborting the server. */
export async function openConnectionsVaultSafely(root?: string, options: ConnectionsVaultOptions = {}): Promise<ConnectionsVault | null> {
  try { return await ConnectionsVault.open(root, options); }
  catch { return null; }
}

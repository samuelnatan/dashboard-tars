import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type ConnectionProvider = 'fish';
export type AuthorizedModule = 'morph-voice';
export interface ConnectionMetadata {
  id: ConnectionProvider; displayName: string; configured: boolean; state: 'not-tested' | 'available' | 'unavailable';
  lastTestAt: string | null; model: string | null; scopes: AuthorizedModule[];
}
interface Config { providers: Partial<Record<ConnectionProvider, { model?: string; scopes: AuthorizedModule[]; lastTestAt?: string; state?: 'available' | 'unavailable' }>> }
interface Secrets { fish?: string }

/** Current-user Windows DPAPI only. No software encryption or plaintext fallback exists. */
export class ConnectionsVault {
  readonly root: string;
  private readonly configPath: string;
  private readonly secretPath: string;
  private config: Config = { providers: {} };
  private secrets: Secrets = {};

  private constructor(root: string) {
    this.root = root;
    this.configPath = join(root, 'connections.json');
    this.secretPath = join(root, 'connections.dpapi');
  }

  static async open(root = process.platform === 'win32' && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'Dashboard-TARS') : ''): Promise<ConnectionsVault> {
    if (process.platform !== 'win32' || !root) throw new Error('Connections vault requires Windows CurrentUser DPAPI.');
    const store = new ConnectionsVault(root);
    await store.secureDirectory();
    const config = await readFile(store.configPath, 'utf8').catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (config) store.config = JSON.parse(config) as Config;
    const encrypted = await readFile(store.secretPath).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (encrypted) store.secrets = JSON.parse(Buffer.from(await store.dpapi('Unprotect', encrypted.toString('base64')), 'base64').toString('utf8')) as Secrets;
    await store.importBootstrap();
    return store;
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
    const sid = await this.powershell("[Console]::Out.Write([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)");
    await this.icacls(this.root, `*${sid}:(OI)(CI)F`);
  }

  private async secureFile(path: string) {
    const sid = await this.powershell("[Console]::Out.Write([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)");
    await this.icacls(path, `*${sid}:F`);
  }

  private async icacls(path: string, grant: string) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('icacls.exe', [path, '/inheritance:r', '/grant:r', grant], { windowsHide: true });
      child.on('error', () => reject(new Error('Required Windows ACL operation failed.')));
      child.on('close', code => code === 0 ? resolve() : reject(new Error('Required Windows ACL operation failed.')));
    });
  }

  private async dpapi(operation: 'Protect' | 'Unprotect', base64: string): Promise<string> {
    const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($s); $r=[Security.Cryptography.ProtectedData]::${operation}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))`;
    return this.powershell(script, base64);
  }

  private async persist(config: Config = this.config, secrets: Secrets = this.secrets) {
    const tempMeta = `${this.configPath}.${randomUUID()}.tmp`;
    const tempSecret = `${this.secretPath}.${randomUUID()}.tmp`;
    try {
      const ciphertext = await this.dpapi('Protect', Buffer.from(JSON.stringify(secrets), 'utf8').toString('base64'));
      await writeFile(tempMeta, JSON.stringify(config, null, 2), { flag: 'wx' });
      await this.secureFile(tempMeta);
      await writeFile(tempSecret, Buffer.from(ciphertext, 'base64'), { flag: 'wx' });
      await this.secureFile(tempSecret);
      await rename(tempMeta, this.configPath);
      await rename(tempSecret, this.secretPath);
    } finally {
      await import('node:fs/promises').then(fs => Promise.all([fs.rm(tempMeta, { force: true }), fs.rm(tempSecret, { force: true })]));
    }
  }

  private async importBootstrap() {
    const envPath = join(this.root, 'morph.env');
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
      const current = this.config.providers.fish ?? { scopes: [] };
      const config = { ...this.config, providers: { ...this.config.providers, fish: current } };
      await this.persist(config, secrets);
      this.secrets = secrets;
      this.config = config;
    }
  }

  list(): { providers: ConnectionMetadata[] } {
    const entry = this.config.providers.fish;
    return { providers: [{ id: 'fish', displayName: 'Fish Audio', configured: Boolean(this.secrets.fish), state: entry?.state ?? 'not-tested', lastTestAt: entry?.lastTestAt ?? null, model: entry?.model ?? null, scopes: [...(entry?.scopes ?? [])] }] };
  }

  async setSecret(id: string, value: unknown) {
    if (id !== 'fish' || typeof value !== 'string' || value.length < 8 || value.length > 8192) throw new Error('Invalid provider secret.');
    const secrets = { ...this.secrets, fish: value };
    const config = { ...this.config, providers: { ...this.config.providers, fish: this.config.providers.fish ?? { scopes: [] } } };
    await this.persist(config, secrets);
    this.secrets = secrets;
    this.config = config;
  }

  async removeSecret(id: string) {
    if (id !== 'fish') throw new Error('Unknown provider.');
    const secrets = { ...this.secrets };
    delete secrets.fish;
    await this.persist(this.config, secrets);
    this.secrets = secrets;
  }

  async update(id: string, model: unknown, scopes: unknown) {
    if (id !== 'fish' || (model !== null && model !== 's3-pro-free') || !Array.isArray(scopes) || scopes.some(x => x !== 'morph-voice')) throw new Error('Invalid provider settings.');
    const config = { ...this.config, providers: { ...this.config.providers, fish: { ...this.config.providers.fish, model: model as string | null ?? undefined, scopes: [...new Set(scopes as AuthorizedModule[])] } } };
    await this.persist(config, this.secrets);
    this.config = config;
  }

  /** Only a module explicitly granted the provider scope can receive the in-memory secret. */
  secretFor(provider: string, module: string): string | undefined {
    if (provider !== 'fish' || module !== 'morph-voice' || !this.config.providers.fish?.scopes.includes('morph-voice')) return undefined;
    return this.secrets.fish;
  }

  modelFor(provider: string, module: string): string | undefined {
    if (provider !== 'fish' || module !== 'morph-voice' || !this.config.providers.fish?.scopes.includes('morph-voice')) return undefined;
    return this.config.providers.fish.model ?? 's3-pro-free';
  }

  async recordTest(available: boolean) {
    const config: Config = { ...this.config, providers: { ...this.config.providers, fish: { ...this.config.providers.fish, scopes: this.config.providers.fish?.scopes ?? [], state: available ? 'available' : 'unavailable', lastTestAt: new Date().toISOString() } } };
    await this.persist(config, this.secrets);
    this.config = config;
  }
}

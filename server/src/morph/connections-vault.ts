import { spawn } from 'node:child_process';
import { mkdir, open as openFile, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';

export type ConnectionProvider = 'fish';
export type AuthorizedModule = 'morph-voice';
export interface ConnectionMetadata {
  id: ConnectionProvider; displayName: string; configured: boolean; state: 'not-tested' | 'available' | 'unavailable';
  lastTestAt: string | null; model: string | null; scopes: AuthorizedModule[];
}
interface Config { revision?: string; providers: Partial<Record<ConnectionProvider, { model?: string; scopes: AuthorizedModule[]; lastTestAt?: string; state?: 'available' | 'unavailable'; bootstrapState?: 'imported' | 'suppressed' }>> }
interface Secrets { fish?: string }
interface SecretEnvelope { revision: string; secrets: Secrets }

async function canonicalPath(path: string) {
  let cursor = resolve(path);
  const suffix: string[] = [];
  while (true) {
    try { return join(await realpath(cursor), ...suffix); }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') return resolve(path);
      const parent = dirname(cursor);
      if (parent === cursor) return resolve(path);
      suffix.unshift(basename(cursor));
      cursor = parent;
    }
  }
}

async function rootsOverlap(left: string, right: string) {
  const a = await canonicalPath(left);
  const b = await canonicalPath(right);
  const nested = (base: string, candidate: string) => {
    const normalizedBase = process.platform === 'win32' ? base.toLowerCase() : base;
    const normalizedCandidate = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    const rel = relative(normalizedBase, normalizedCandidate);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
  };
  return nested(a, b) || nested(b, a);
}

function localAppDataRoot() {
  return process.env.LOCALAPPDATA || (process.platform === 'win32' ? join(process.env.USERPROFILE ?? homedir(), 'AppData', 'Local') : '');
}

function dashboardDataRoot() {
  return join(localAppDataRoot() || homedir(), 'Dashboard-TARS');
}

function normalizedPath(path: string) {
  const value = resolve(path);
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/** Production secrets are available only to the official, default-port/default-data invocation. */
export function hasTrustedProductionConnectionsMode() {
  if (process.env.PAINEL_EXECUTION_MODE !== 'production') return false;
  if (process.env.NODE_TEST_CONTEXT !== undefined || process.env.NODE_ENV === 'test' || process.env.PAINEL_REVIEW_TEST === '1' || process.env.PAINEL_PREVIEW === '1' || process.env.PAINEL_MODE?.toLowerCase() === 'preview') return false;
  if (Number(process.env.PAINEL_PORTA || 4411) !== 4411) return false;
  if (process.env.PAINEL_DADOS && normalizedPath(process.env.PAINEL_DADOS) !== normalizedPath(dashboardDataRoot())) return false;
  return true;
}

async function trustedProductionConnectionsRoot() {
  if (!hasTrustedProductionConnectionsMode()) return false;
  if (!process.env.PAINEL_DADOS) return true;
  return (await canonicalPath(process.env.PAINEL_DADOS)) === (await canonicalPath(dashboardDataRoot()));
}

const localLockTails = new Map<string, Promise<void>>();

async function serializeInProcess<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = localLockTails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>(resolveGate => { release = resolveGate; });
  const tail = previous.then(() => gate);
  localLockTails.set(key, tail);
  await previous;
  try { return await operation(); }
  finally {
    release();
    if (localLockTails.get(key) === tail) localLockTails.delete(key);
  }
}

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
  private readonly journalPath: string;
  private readonly lockDatabasePath: string;
  private readonly protector: DpapiProtector;
  private config: Config = { providers: {} };
  private secrets: Secrets = {};
  private mutationTail: Promise<unknown> = Promise.resolve();

  private constructor(root: string, protector: DpapiProtector) {
    this.root = root;
    this.configPath = join(root, 'connections.json');
    this.secretPath = join(root, 'connections.dpapi');
    this.journalPath = join(root, 'connections.pending');
    this.lockDatabasePath = join(root, 'connections.lock.db');
    this.protector = protector;
  }

  static async open(root?: string, options: ConnectionsVaultOptions = {}): Promise<ConnectionsVault> {
    const inTestRunner = process.env.NODE_TEST_CONTEXT !== undefined;
    const isolatedMode = process.env.NODE_ENV === 'test' || process.env.PAINEL_REVIEW_TEST === '1' || process.env.PAINEL_PREVIEW === '1' || process.env.PAINEL_MODE?.toLowerCase() === 'preview';
    const productionRoot = localAppDataRoot() ? join(localAppDataRoot(), 'Dashboard-TARS') : '';
    if (isolatedMode && !inTestRunner) throw new Error('Connections vault is disabled in preview/test mode.');
    if (!inTestRunner && !await trustedProductionConnectionsRoot()) throw new Error('Connections vault requires an explicitly trusted production launch.');
    if (inTestRunner && !root) throw new Error('Node tests must supply an isolated Connections vault root.');
    if (!inTestRunner && root !== undefined) throw new Error('Explicit Connections vault roots are restricted to Node tests.');
    if (options.protector && !inTestRunner) throw new Error('Custom secret protectors are restricted to Node tests.');
    const resolvedRoot = root ? resolve(root) : productionRoot;
    if (!resolvedRoot || !isAbsolute(resolvedRoot) || !productionRoot && !inTestRunner) throw new Error('Connections vault requires Windows CurrentUser DPAPI.');
    if (inTestRunner && productionRoot && await rootsOverlap(resolvedRoot, productionRoot)) throw new Error('Node tests cannot open or nest under the production Connections vault.');
    const protector = options.protector ?? (process.platform === 'win32' ? new WindowsCurrentUserDpapi() : undefined);
    if (!protector || (process.platform !== 'win32' && !options.protector)) throw new Error('Connections vault requires Windows CurrentUser DPAPI.');
    await mkdir(resolvedRoot, { recursive: true });
    const store = new ConnectionsVault(await realpath(resolvedRoot), protector);
    await store.secureDirectory();
    await store.withFileLock(async () => {
      await store.secureExistingFile(store.configPath);
      await store.secureExistingFile(store.secretPath);
      await store.recoverPending();
      await store.loadCurrent();
    });
    const probe = Buffer.from('Dashboard TARS DPAPI readiness check');
    if (!(await protector.unprotect(await protector.protect(probe))).equals(probe)) throw new Error('Connections vault protection check failed.');
    await store.importBootstrap();
    return store;
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationTail.then(() => this.withFileLock(async () => {
      await this.recoverPending();
      await this.loadCurrent();
      return operation();
    }), () => this.withFileLock(async () => {
      await this.recoverPending();
      await this.loadCurrent();
      return operation();
    }));
    this.mutationTail = result.then(() => undefined, () => undefined);
    return result;
  }

  private async withFileLock<T>(operation: () => Promise<T>): Promise<T> {
    const key = process.platform === 'win32' ? resolve(this.root).toLowerCase() : resolve(this.root);
    return serializeInProcess(key, async () => {
      const wasPresent = await stat(this.lockDatabasePath).then(() => true).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : Promise.reject(e));
      const database = new DatabaseSync(this.lockDatabasePath);
      try {
      database.exec('PRAGMA busy_timeout = 0;');
      const deadline = Date.now() + 120_000;
      while (true) {
        try { database.exec('BEGIN IMMEDIATE;'); break; }
        catch (error) {
          if (!/database is locked|database is busy/i.test((error as Error).message) || Date.now() >= deadline) throw new Error('Unable to acquire Connections vault transaction lock.');
          await new Promise(resolveWait => setTimeout(resolveWait, 25));
        }
      }
      database.exec('CREATE TABLE IF NOT EXISTS vault_lock (id INTEGER PRIMARY KEY CHECK (id = 1));');
        if (!wasPresent) await this.secureFile(this.lockDatabasePath);
        try { return await operation(); }
        finally { database.exec('COMMIT;'); }
      } catch (error) {
        try { database.exec('ROLLBACK;'); } catch { /* the transaction may already have ended */ }
        throw error;
      } finally { database.close(); }
    });
  }

  private async loadCurrent() {
    const configText = await readFile(this.configPath, 'utf8').catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    const config = configText ? JSON.parse(configText) as Config : { providers: {} };
    const encrypted = await readFile(this.secretPath).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    let secrets: Secrets = {};
    if (encrypted) {
      const envelope = JSON.parse((await this.protector.unprotect(encrypted)).toString('utf8')) as SecretEnvelope;
      if (!config.revision || config.revision !== envelope.revision) throw new Error('Connections vault revision mismatch.');
      secrets = envelope.secrets;
    } else if (config.revision) throw new Error('Connections vault payload is missing.');
    this.config = config;
    this.secrets = secrets;
  }

  private async atomicWrite(path: string, content: string | Buffer) {
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      const handle = await openFile(temp, 'wx', 0o600);
      try { await handle.writeFile(content); await handle.sync(); }
      finally { await handle.close(); }
      await this.secureFile(temp);
      await rename(temp, path);
    } finally { await rm(temp, { force: true }); }
  }

  private async recoverPending() {
    const exists = await stat(this.journalPath).then(() => true).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : Promise.reject(e));
    if (!exists) return;
    await this.secureFile(this.journalPath);
    const journal = await readFile(this.journalPath, 'utf8').catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : Promise.reject(e));
    if (!journal) return;
    const transaction = JSON.parse(journal) as { previousRevision?: string; config: Config; ciphertext: string };
    const encrypted = Buffer.from(transaction.ciphertext, 'base64');
    const envelope = JSON.parse((await this.protector.unprotect(encrypted)).toString('utf8')) as SecretEnvelope;
    if (!transaction.config.revision || transaction.config.revision !== envelope.revision) throw new Error('Connections vault journal revision mismatch.');
    const currentConfig: Config = await readFile(this.configPath, 'utf8').then(value => JSON.parse(value) as Config).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? { providers: {} } : Promise.reject(e));
    if (currentConfig.revision !== transaction.previousRevision && currentConfig.revision !== transaction.config.revision) throw new Error('Connections vault journal base revision mismatch.');
    await this.atomicWrite(this.secretPath, encrypted);
    await this.atomicWrite(this.configPath, JSON.stringify(transaction.config, null, 2));
    await rm(this.journalPath, { force: true });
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
    const previousRevision = this.config.revision;
    const revision = randomUUID();
    const committed = { ...config, revision };
    const ciphertext = await this.protector.protect(Buffer.from(JSON.stringify({ revision, secrets } satisfies SecretEnvelope), 'utf8'));
    await this.atomicWrite(this.journalPath, JSON.stringify({ previousRevision, config: committed, ciphertext: ciphertext.toString('base64') }));
    await this.recoverPending();
    return committed;
  }

  private async importBootstrap() {
    await this.serialize(async () => {
      const envPath = join(this.root, 'morph.env');
      const exists = await stat(envPath).then(() => true).catch(e => (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : Promise.reject(e));
      if (exists) await this.secureFile(envPath);
      if (this.config.providers.fish?.bootstrapState || !exists) return;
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
    });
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

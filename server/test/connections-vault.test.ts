import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ConnectionsVault, openConnectionsVaultSafely, testOnlyDpapiProtector } from '../src/morph/connections-vault.js';
import { tratarConnections } from '../src/morph/connections-vault-routes.js';

function runNode(script: string, env: NodeJS.ProcessEnv, expectedExitCode = 0) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { env, windowsHide: true });
    let stdout = ''; let stderr = '';
    child.stdout.setEncoding('utf8').on('data', text => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', text => { stderr += text; });
    child.on('error', reject);
    child.on('close', code => code === expectedExitCode ? resolve(stdout) : reject(new Error(`Child process failed (${code}): ${stderr}`)));
  });
}

function isolatedChildEnvironment(overrides: NodeJS.ProcessEnv = {}, includeTestContext = true): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'HOMEDRIVE', 'HOMEPATH', 'COMSPEC']) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  if (includeTestContext && process.env.NODE_TEST_CONTEXT !== undefined) env.NODE_TEST_CONTEXT = process.env.NODE_TEST_CONTEXT;
  return { ...env, ...overrides };
}

test('connections vault encrypts at rest, scopes access, survives restart, tombstones bootstrap and locks ACLs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dashboard-connections-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const protector = process.platform === 'win32' ? undefined : testOnlyDpapiProtector();
  const open = (path = root) => ConnectionsVault.open(path, protector ? { protector } : {});
  if (process.platform !== 'win32') await assert.rejects(ConnectionsVault.open(root), /Windows CurrentUser DPAPI/);
  await assert.rejects(ConnectionsVault.open(undefined, protector ? { protector } : {}), /must supply an isolated/);
  const oldLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  const productionRoot = join(root, 'Dashboard-TARS');
  try {
    await assert.rejects(ConnectionsVault.open(productionRoot, protector ? { protector } : {}), /cannot open or nest under the production/);
    await assert.rejects(ConnectionsVault.open(root, protector ? { protector } : {}), /cannot open or nest under the production/, 'a test root cannot be an ancestor of production');
    await mkdir(productionRoot, { recursive: true });
    const alias = join(root, 'production-alias');
    await symlink(productionRoot, alias, process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(ConnectionsVault.open(alias, protector ? { protector } : {}), /cannot open or nest under the production/, 'a symlink/junction alias to production is refused');
  }
  finally { if (oldLocalAppData === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = oldLocalAppData; }
  const vaultModule = pathToFileURL(fileURLToPath(new URL('../src/morph/connections-vault.js', import.meta.url))).href;
  const productionCandidate = join(root, 'production-candidate');
  const protectedRootScript = "const { openConnectionsVaultSafely } = await import(process.env.VAULT_MODULE); const vault = await openConnectionsVaultSafely(); process.stdout.write(vault ? 'opened' : 'disabled');";
  const deniedLaunches: Array<[string, NodeJS.ProcessEnv]> = [
    ['mode absent', isolatedChildEnvironment({ VAULT_MODULE: vaultModule, LOCALAPPDATA: productionCandidate }, false)],
    ['development launch', isolatedChildEnvironment({ VAULT_MODULE: vaultModule, LOCALAPPDATA: productionCandidate, PAINEL_EXECUTION_MODE: 'development' }, false)],
    ['preview launch mode', isolatedChildEnvironment({ VAULT_MODULE: vaultModule, LOCALAPPDATA: productionCandidate, PAINEL_EXECUTION_MODE: 'preview' }, false)],
    ['preview on another port', isolatedChildEnvironment({ VAULT_MODULE: vaultModule, LOCALAPPDATA: productionCandidate, PAINEL_EXECUTION_MODE: 'production', PAINEL_PORTA: '4420' }, false)],
    ['different PAINEL_DADOS root', isolatedChildEnvironment({ VAULT_MODULE: vaultModule, LOCALAPPDATA: productionCandidate, PAINEL_EXECUTION_MODE: 'production', PAINEL_PORTA: '4411', PAINEL_DADOS: join(root, 'preview-data') }, false)],
  ];
  for (const [reason, env] of deniedLaunches) {
    assert.equal(await runNode(protectedRootScript, env), 'disabled', `${reason} cannot open production secrets`);
    await assert.rejects(stat(join(env.LOCALAPPDATA!, 'Dashboard-TARS')), { code: 'ENOENT' }, `${reason} must not create/open the production vault`);
  }
  const bootstrap = `FISH_API_KEY=synthetic-${randomUUID()}-never-log-this\r\n`;
  await writeFile(join(root, 'morph.env'), bootstrap, { encoding: 'utf8' });
  if (process.platform === 'win32') execFileSync('icacls.exe', [join(root, 'morph.env'), '/grant', '*S-1-1-0:R'], { stdio: 'ignore' });
  const failureRoot = await mkdtemp(join(tmpdir(), 'dashboard-connections-failure-'));
  t.after(() => rm(failureRoot, { recursive: true, force: true }));
  const synthetic = `synthetic-${randomUUID()}-never-log-this`;
  const replacement = `replacement-${randomUUID()}-never-log-this`;
  const first = await open();
  const failedEncryption = await openConnectionsVaultSafely(failureRoot, { protector: testOnlyDpapiProtector({ fail: true }) });
  assert.equal(failedEncryption, null, 'initial protection failure disables secret features without aborting Dashboard startup');
  assert.equal(first.secretFor('fish', 'morph-voice'), undefined, 'bootstrap secret stays unavailable until explicit scope is granted');
  assert.equal(first.secretFor('fish', 'morph-voice', 'legacy-env-key'), undefined, 'legacy env fallback obeys explicit scope');
  await first.update('fish', 's3-pro-free', ['morph-voice']);
  assert.equal(await readFile(join(root, 'morph.env'), 'utf8'), bootstrap, 'bootstrap contents remain unchanged');
  assert.equal(first.secretFor('fish', 'morph-voice'), bootstrap.split('=')[1]!.trim());
  await first.setSecret('fish', synthetic);
  await first.setSecret('fish', replacement);
  assert.equal(first.secretFor('fish', 'morph-voice'), replacement);
  assert.equal(first.secretFor('fish', 'other-module'), undefined);
  assert.equal(JSON.stringify(first.list()).includes(synthetic), false);
  assert.equal(JSON.stringify(first.list()).includes(replacement), false);

  const route = async (method: string, path: string, body?: unknown) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as Readable & { method: string };
    req.method = method;
    let response: { status: number; body: unknown } | undefined;
    await tratarConnections(first, req as never, path, (status, value) => { response = { status, body: value }; }, async received => received === replacement);
    return response;
  };
  for (const response of [await route('GET', '/api/settings/connections'), await route('POST', '/api/settings/connections/providers/fish/settings', { model: 's3-pro-free', scopes: ['morph-voice'] }), await route('POST', '/api/settings/connections/providers/fish/test')]) {
    assert.ok(response);
    assert.equal(JSON.stringify(response).includes(synthetic), false, 'API output is redacted');
  }
  await Promise.all([
    first.update('fish', 's3-pro-free', []),
    first.update('fish', 's3-pro-free', ['morph-voice']),
    first.setSecret('fish', replacement),
    first.recordTest(true),
  ]);
  assert.equal(first.secretFor('fish', 'morph-voice'), replacement, 'concurrent writes preserve the secret and authorized scope');
  assert.equal(first.list().providers[0]!.state, 'available', 'concurrent metadata updates remain committed');

  const config = await readFile(join(root, 'connections.json'), 'utf8');
  const protectedFile = await readFile(join(root, 'connections.dpapi'), 'utf8');
  assert.equal(config.includes(synthetic), false);
  assert.equal(config.includes(replacement), false);
  assert.equal(protectedFile.includes(synthetic), false);
  assert.equal(protectedFile.includes(replacement), false);

  const configRecord = JSON.parse(config) as { revision: string };
  await writeFile(join(root, 'connections.json'), JSON.stringify({ ...configRecord, revision: 'partial-commit' }));
  await assert.rejects(open(), /revision mismatch/);
  await writeFile(join(root, 'connections.json'), config);

  const restarted = await open();
  assert.equal(restarted.secretFor('fish', 'morph-voice'), replacement, 'DPAPI CurrentUser secret survives process restart');
  const script = "const { ConnectionsVault, testOnlyDpapiProtector } = await import(process.env.VAULT_MODULE); const options = process.platform === 'win32' ? {} : { protector: testOnlyDpapiProtector() }; const v = await ConnectionsVault.open(process.env.VAULT_ROOT, options); process.stdout.write(v.secretFor('fish', 'morph-voice') ? 'persisted' : 'missing');";
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8', env: isolatedChildEnvironment({ VAULT_MODULE: vaultModule, VAULT_ROOT: root }),
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, 'persisted', 'a fresh backend process under the same Windows user can unprotect the vault');

  const concurrentScript = "const { ConnectionsVault, testOnlyDpapiProtector } = await import(process.env.VAULT_MODULE); const options = process.platform === 'win32' ? {} : { protector: testOnlyDpapiProtector() }; const v = await ConnectionsVault.open(process.env.VAULT_ROOT, options); if (process.env.OP === 'secret') await v.setSecret('fish', process.env.SYNTHETIC_VALUE); else { await v.update('fish', 's3-pro-free', ['morph-voice']); await v.recordTest(true); } process.stdout.write('done');";
  const concurrentBase = isolatedChildEnvironment({ VAULT_MODULE: vaultModule, VAULT_ROOT: root });
  const childA = runNode(concurrentScript, { ...concurrentBase, OP: 'secret', SYNTHETIC_VALUE: `concurrent-${randomUUID()}-synthetic` });
  const childB = runNode(concurrentScript, { ...concurrentBase, OP: 'metadata' });
  assert.deepEqual(await Promise.all([childA, childB]), ['done', 'done'], 'independent backend processes serialize vault writes');
  const crossProcess = await open();
  assert.equal(crossProcess.list().providers[0]!.configured, true);
  assert.deepEqual(crossProcess.list().providers[0]!.scopes, ['morph-voice']);
  assert.equal(crossProcess.list().providers[0]!.state, 'available', 'concurrent process writes preserve unrelated metadata');

  for (const crashAt of ['after-journal', 'after-secret', 'after-config'] as const) {
    const crashRoot = await mkdtemp(join(tmpdir(), `dashboard-connections-${crashAt}-`));
    t.after(() => rm(crashRoot, { recursive: true, force: true }));
    const normal = await ConnectionsVault.open(crashRoot, protector ? { protector } : {});
    await normal.update('fish', 's3-pro-free', ['morph-voice']);
    const crashScript = "const { ConnectionsVault, testOnlyDpapiProtector } = await import(process.env.VAULT_MODULE); const existsSync = (await import('node:fs')).existsSync; const proto = ConnectionsVault.prototype; if (process.env.CRASH_AT === 'after-journal') { const recover = proto.recoverPending; proto.recoverPending = async function() { if (existsSync(process.env.VAULT_ROOT + '/connections.pending')) process.exit(86); return recover.call(this); }; } else { const atomicWrite = proto.atomicWrite; proto.atomicWrite = async function(path, content) { const result = await atomicWrite.call(this, path, content); if ((process.env.CRASH_AT === 'after-secret' && path.endsWith('connections.dpapi')) || (process.env.CRASH_AT === 'after-config' && path.endsWith('connections.json'))) process.exit(86); return result; }; } const options = process.platform === 'win32' ? {} : { protector: testOnlyDpapiProtector() }; const v = await ConnectionsVault.open(process.env.VAULT_ROOT, options); await v.setSecret('fish', process.env.SYNTHETIC_VALUE);";
    await runNode(crashScript, { ...concurrentBase, VAULT_ROOT: crashRoot, CRASH_AT: crashAt, SYNTHETIC_VALUE: `crash-${randomUUID()}-synthetic` }, 86);
    const recovered = await ConnectionsVault.open(crashRoot, protector ? { protector } : {});
    assert.ok(recovered.secretFor('fish', 'morph-voice')?.startsWith('crash-'), `transaction recovers after ${crashAt}`);
    await assert.rejects(readFile(join(crashRoot, 'connections.pending')), { code: 'ENOENT' });
  }
  if (process.platform === 'win32') {
    const acl = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `@('${root.replaceAll("'", "''")}','${join(root, 'morph.env').replaceAll("'", "''")}','${join(root, 'connections.json').replaceAll("'", "''")}','${join(root, 'connections.dpapi').replaceAll("'", "''")}','${join(root, 'connections.lock.db').replaceAll("'", "''")}') | ForEach-Object { $a=Get-Acl -LiteralPath $_; if (!$a.AreAccessRulesProtected) { exit 3 }; $a.Access | ForEach-Object { if ($_.IdentityReference.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().Name) { exit 4 } } }; 'protected'`], { encoding: 'utf8' });
    assert.equal(acl.trim(), 'protected');
  }
  if (process.platform === 'win32') {
    const trustedLocalAppData = await mkdtemp(join(tmpdir(), 'dashboard-connections-production-'));
    t.after(() => rm(trustedLocalAppData, { recursive: true, force: true }));
    const trustedEnv = isolatedChildEnvironment({ LOCALAPPDATA: trustedLocalAppData, PAINEL_EXECUTION_MODE: 'production', PAINEL_PORTA: '4411', VAULT_MODULE: vaultModule }, false);
    const startProduction = "const { openConnectionsVaultSafely } = await import(process.env.VAULT_MODULE); const v = await openConnectionsVaultSafely(); if (!v) process.exit(2); await v.update('fish', 's3-pro-free', ['morph-voice']); await v.setSecret('fish', process.env.SYNTHETIC_VALUE); process.stdout.write('started');";
    const restartProduction = "const { openConnectionsVaultSafely } = await import(process.env.VAULT_MODULE); const v = await openConnectionsVaultSafely(); process.stdout.write(v?.secretFor('fish', 'morph-voice') ? 'recovered' : 'missing');";
    assert.equal(await runNode(startProduction, { ...trustedEnv, SYNTHETIC_VALUE: `production-${randomUUID()}-synthetic` }), 'started', 'explicit production mode opens the DPAPI vault');
    assert.equal(await runNode(restartProduction, trustedEnv), 'recovered', 'production DPAPI vault recovers after a backend restart');
  }
  await restarted.removeSecret('fish');
  assert.equal(restarted.secretFor('fish', 'morph-voice'), undefined);
  assert.equal(restarted.secretFor('fish', 'morph-voice', 'legacy-env-key'), undefined, 'removal tombstone suppresses the legacy env fallback');
  const afterRestart = await open();
  assert.equal(afterRestart.secretFor('fish', 'morph-voice'), undefined, 'bootstrap removal is not undone by restart');
});

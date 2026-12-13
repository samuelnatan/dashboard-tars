import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ConnectionsVault, openConnectionsVaultSafely, testOnlyDpapiProtector } from '../src/morph/connections-vault.js';
import { tratarConnections } from '../src/morph/connections-vault-routes.js';

test('connections vault encrypts at rest, scopes access, survives restart, tombstones bootstrap and locks ACLs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dashboard-connections-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const protector = process.platform === 'win32' ? undefined : testOnlyDpapiProtector();
  const open = (path = root) => ConnectionsVault.open(path, protector ? { protector } : {});
  if (process.platform !== 'win32') await assert.rejects(ConnectionsVault.open(root), /Windows CurrentUser DPAPI/);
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
    encoding: 'utf8', env: { ...process.env, VAULT_MODULE: pathToFileURL(fileURLToPath(new URL('../src/morph/connections-vault.js', import.meta.url))).href, VAULT_ROOT: root },
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, 'persisted', 'a fresh backend process under the same Windows user can unprotect the vault');
  if (process.platform === 'win32') {
    const acl = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `@('${root.replaceAll("'", "''")}','${join(root, 'morph.env').replaceAll("'", "''")}','${join(root, 'connections.json').replaceAll("'", "''")}','${join(root, 'connections.dpapi').replaceAll("'", "''")}') | ForEach-Object { $a=Get-Acl -LiteralPath $_; if (!$a.AreAccessRulesProtected) { exit 3 }; $a.Access | ForEach-Object { if ($_.IdentityReference.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().Name) { exit 4 } } }; 'protected'`], { encoding: 'utf8' });
    assert.equal(acl.trim(), 'protected');
  }
  await restarted.removeSecret('fish');
  assert.equal(restarted.secretFor('fish', 'morph-voice'), undefined);
  assert.equal(restarted.secretFor('fish', 'morph-voice', 'legacy-env-key'), undefined, 'removal tombstone suppresses the legacy env fallback');
  const afterRestart = await open();
  assert.equal(afterRestart.secretFor('fish', 'morph-voice'), undefined, 'bootstrap removal is not undone by restart');
});

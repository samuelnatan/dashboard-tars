import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ConnectionsVault } from '../src/morph/connections-vault.js';
import { tratarConnections } from '../src/morph/connections-vault-routes.js';

test('Windows vault encrypts at rest, scopes service access, survives restart and locks ACLs', { skip: process.platform !== 'win32' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'dashboard-connections-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const synthetic = `synthetic-${randomUUID()}-never-log-this`;
  const replacement = `replacement-${randomUUID()}-never-log-this`;
  const first = await ConnectionsVault.open(root);
  const failedEncryption = await ConnectionsVault.open(root);
  (failedEncryption as unknown as { dpapi: () => Promise<string> }).dpapi = async () => { throw new Error('simulated DPAPI failure'); };
  await assert.rejects(failedEncryption.setSecret('fish', synthetic));
  assert.equal(failedEncryption.secretFor('fish', 'morph-voice'), undefined, 'encryption failure does not expose an in-memory key');
  await first.setSecret('fish', synthetic);
  await first.setSecret('fish', replacement);
  assert.equal(first.secretFor('fish', 'morph-voice'), undefined, 'secret is not available without an explicit scope');
  await first.update('fish', 's3-pro-free', ['morph-voice']);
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

  const config = await readFile(join(root, 'connections.json'), 'utf8');
  const protectedFile = await readFile(join(root, 'connections.dpapi'), 'utf8');
  assert.equal(config.includes(synthetic), false);
  assert.equal(config.includes(replacement), false);
  assert.equal(protectedFile.includes(synthetic), false);
  assert.equal(protectedFile.includes(replacement), false);

  const restarted = await ConnectionsVault.open(root);
  assert.equal(restarted.secretFor('fish', 'morph-voice'), replacement, 'DPAPI CurrentUser secret survives process restart');
  const script = "const { ConnectionsVault } = await import(process.env.VAULT_MODULE); const v = await ConnectionsVault.open(process.env.VAULT_ROOT); process.stdout.write(v.secretFor('fish', 'morph-voice') ? 'persisted' : 'missing');";
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8', env: { ...process.env, VAULT_MODULE: pathToFileURL(fileURLToPath(new URL('../src/morph/connections-vault.js', import.meta.url))).href, VAULT_ROOT: root },
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, 'persisted', 'a fresh backend process under the same Windows user can unprotect the vault');
  const acl = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `@('${root.replaceAll("'", "''")}','${join(root, 'connections.json').replaceAll("'", "''")}','${join(root, 'connections.dpapi').replaceAll("'", "''")}') | ForEach-Object { $a=Get-Acl -LiteralPath $_; if (!$a.AreAccessRulesProtected) { exit 3 }; $a.Access | ForEach-Object { if ($_.IdentityReference.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().Name) { exit 4 } } }; 'protected'`], { encoding: 'utf8' });
  assert.equal(acl.trim(), 'protected');
  await restarted.removeSecret('fish');
  assert.equal(restarted.secretFor('fish', 'morph-voice'), undefined);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectarTodas } from '../src/morph/standalone/clis.js';

// Teste real, somente leitura: detecta e lista as CLIs instaladas neste PC (roda só --version e --help).
// Não faz login, não abre conta, não envia pedido a nenhuma IA e não gasta nada.
test('Standalone real: detecta e lista as CLIs instaladas sem fazer login', async t => {
  const lista = await detectarTodas();
  assert.deepEqual(lista.map(c => c.id), ['codex', 'claude', 'antigravity']);
  for (const c of lista) {
    assert.equal(c.login, 'nao_verificado');
    assert.ok(c.loginOficial.length > 0);
    if (c.instalado) {
      assert.ok(c.executavel && !/[\\/]/.test(c.executavel), `${c.id}: só o nome do arquivo`);
      assert.ok(c.versao, `${c.id}: versão lida de --version`);
    } else assert.equal(c.prontaParaExecutar, false);
  }
  const instaladas = lista.filter(c => c.instalado);
  t.diagnostic(lista.map(c => `${c.id}=${c.instalado ? `${c.versao}${c.prontaParaExecutar ? ' pronta' : ' sem flags de execução'}` : 'ausente'}`).join('; '));
  if (!instaladas.length) t.skip('nenhuma CLI instalada neste PC');
});

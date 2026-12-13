import assert from 'node:assert/strict';
import { test } from 'node:test';
import { antigravity, claude, codex, executorReal, type ProvedorConexao } from '../src/morph/conexoes-descoberta.js';

/**
 * Descoberta real, somente leitura: `--help`, `--version`, `auth/login status` e listas de modelos dos CLIs instalados.
 * Não faz login e não gera chamada paga. Provedor ausente na máquina (como no CI) é pulado, não aprovado.
 */
for (const [provedor, exigeModelos] of [[claude, false], [codex, true], [antigravity, false]] as [ProvedorConexao, boolean][]) {
  test(`descoberta real (somente leitura): ${provedor.id}`, async t => {
    const d = await provedor.descobrir(executorReal);
    if (!d.disponivel) { t.skip(`${provedor.nome} não está instalado nesta máquina`); return; }
    if (!d.esforcos.length && !d.modelos.length) { t.skip(`${provedor.nome} não respondeu (sem rede ou ocupado): ${d.aviso ?? ''}`); return; }
    if (exigeModelos) assert.ok(d.modelos.length > 0, 'catálogo de modelos lido do CLI');
    for (const m of d.modelos) assert.ok(m.id && m.nome);
    t.diagnostic(`${provedor.id}: versão=${d.versao} autenticado=${d.autenticado} modelos=${d.modelos.length} esforços=${d.esforcos.join(',')}`);
  });
}

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { motivoDeExclusao } from '../src/morph/biblioteca/escopo.js';
import { fontesLegado, lerLegado } from '../src/morph/biblioteca/legado.js';
import { exportarLegado, migrarLegado } from '../src/morph/biblioteca/migrador.js';
import { validarEntrada } from '../src/morph/biblioteca/schema.js';

// Somente leitura contra o legado real. Defina MORPH_BRAIN_REAL com a raiz do TARS-BRAIN; sem ela o teste é pulado.
// Nada é escrito: a migração real é a OCE-76.
const brain = process.env.MORPH_BRAIN_REAL || '';
const estudio = brain ? join(brain, '03-recursos', 'FERRAMENTAS', 'STUDIO') : '';
const disponivel = estudio !== '' && existsSync(join(estudio, 'estilos', 'ESTILOS.md'));
const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

test('legado real: migra em memória, valida o schema, volta sem perda e não altera nenhum arquivo', { skip: !disponivel && 'defina MORPH_BRAIN_REAL com um TARS-BRAIN real' }, () => {
  const fontes = fontesLegado.map(f => join(estudio, ...f.arquivo.split('/'))).filter(existsSync);
  const antes = fontes.map(hash);
  const { arquivos } = lerLegado(estudio);
  const r = migrarLegado(estudio);
  assert.ok(r.entradas.length > 0);
  assert.deepEqual(r.entradas.filter(e => motivoDeExclusao(e.id, e.nome, JSON.stringify(e.legado?.campos ?? {}))).map(e => e.id), [], 'OmniVoice e vitrine paga não entram');
  for (const e of r.entradas) assert.deepEqual(validarEntrada(e), [], e.id);
  assert.equal(new Set(r.entradas.map(e => e.id)).size, r.entradas.length);
  assert.equal(r.entradas.length + r.excluidos.length, arquivos.reduce((n, a) => n + a.linhas.length, 0), 'uma entrada por linha, fora as excluídas de propósito');
  for (const v of exportarLegado(r.entradas)) {
    const o0 = arquivos.find(a => a.arquivo === v.arquivo)!;
    const o = { ...o0, linhas: o0.linhas.filter((_, i) => !r.excluidos.some(x => x.arquivo === v.arquivo && x.ordem === i)) };
    assert.deepEqual(v.colunas, o.colunas);
    assert.deepEqual(v.linhas, o.linhas, v.arquivo);
  }
  assert.deepEqual(fontes.map(hash), antes, 'o TARS-BRAIN real não foi alterado');
});

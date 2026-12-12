import assert from 'node:assert/strict';
import { etapasMotor } from '../../shared/morph.js';
import type { PortaMotor } from '../src/morph/porta.js';

/** O mesmo contrato roda contra o fake e contra o adaptador real: se divergirem, o teste acusa. */
export async function verificarContrato(porta: PortaMotor): Promise<string> {
  const capacidades = await porta.capacidades();
  assert.equal(capacidades.omnivoice, false);
  assert.deepEqual(capacidades.formatos, ['16:9']);
  assert.ok(capacidades.estilos.some(e => e.id === 'documentario'));
  assert.deepEqual((await porta.listarEstilos()).map(e => e.id), capacidades.estilos.map(e => e.id));

  const criado = await porta.criarProjeto({ titulo: 'Como a chuva se forma' });
  assert.equal(criado.titulo, 'Como a chuva se forma');
  assert.equal(criado.estado, 'novo');
  assert.equal(criado.formato, '16:9');
  assert.deepEqual(criado.etapas.map(e => e.nome), [...etapasMotor]);
  assert.equal(await porta.estado('nao-existe'), null);

  await porta.rodarEtapa(criado.id, 'tempos');
  const meio = await porta.abrirProjeto(criado.id);
  assert.ok(meio);
  assert.deepEqual(meio.etapas.filter(e => e.status === 'ok').map(e => e.nome), ['roteiro', 'voz', 'tempos']);
  assert.equal(meio.estado, 'parado');

  await porta.rodarEtapa(criado.id, 'miniatura');
  assert.equal((await porta.estado(criado.id))?.estado, 'pronto');
  assert.equal(await porta.cancelar(criado.id), false);
  await assert.rejects(() => porta.criarProjeto({ titulo: '  ' }), /Título obrigatório/);
  return criado.id;
}

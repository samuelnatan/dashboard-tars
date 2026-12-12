import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { ErroFila, FilaRender, chaveJob, problemasDoRelatorio } from '../src/morph/fila.js';
import { relatorioValido } from './render-helpers.js';

function nova(opcoes: ConstructorParameters<typeof FilaRender>[1] = {}) {
  const relogio = { t: 1_000_000 };
  const fila = new FilaRender(new DatabaseSync(':memory:'), { leaseMs: 1000, backoffBaseMs: 100, backoffMaxMs: 1000, maxTentativas: 3, ...opcoes, agora: () => relogio.t });
  return { fila, relogio, avancar: (ms: number) => { relogio.t += ms; } };
}

test('idempotência: mesma etapa e mesmas entradas (em qualquer ordem de chaves) dão o mesmo job', () => {
  const { fila } = nova();
  const a = fila.enfileirar('render', { projeto: 'p1', ate: 'montagem' });
  const b = fila.enfileirar('render', { ate: 'montagem', projeto: 'p1' });
  assert.equal(a.reaproveitado, false);
  assert.equal(b.reaproveitado, true);
  assert.equal(a.job.id, b.job.id);
  assert.equal(a.job.chave, chaveJob('render', { projeto: 'p1', ate: 'montagem' }));
  assert.notEqual(fila.enfileirar('render', { projeto: 'p2', ate: 'montagem' }).job.id, a.job.id);
  assert.notEqual(fila.enfileirar('outra', { projeto: 'p1', ate: 'montagem' }).job.id, a.job.id);
  assert.equal(fila.listar().length, 3);
});

test('lease: reivindicar abre lease; heartbeat estende; sem heartbeat o lease vence e volta com backoff exponencial', () => {
  const { fila, avancar } = nova({ maxTentativas: 4 });
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  const c1 = fila.reivindicar('sampc')!;
  assert.equal(c1.cerca, 1);
  assert.equal(c1.job.estado, 'executando');
  assert.equal(fila.reivindicar('outro'), null, 'job com lease vivo não é entregue a outro executor');

  avancar(900);
  fila.heartbeat(job.id, 1, 0.4, 'etapa montagem');
  avancar(900); // 1800 ms desde o claim, mas o heartbeat estendeu
  assert.equal(fila.obter(job.id).estado, 'executando');
  assert.equal(fila.obter(job.id).progresso, 0.4);

  avancar(150); // 1950: o lease estendido venceu em 1900
  let atual = fila.obter(job.id);
  assert.equal(atual.estado, 'pendente');
  assert.equal(atual.tentativas, 1);
  assert.equal(fila.reivindicar('sampc'), null, 'backoff de 100 ms (contado do vencimento) ainda não passou');
  avancar(50);
  const c2 = fila.reivindicar('sampc')!;
  assert.equal(c2.cerca, 2);

  avancar(1000); // vence de novo: backoff dobra (200 ms)
  assert.equal(fila.obter(job.id).estado, 'pendente');
  assert.equal(fila.backoff(1), 100);
  assert.equal(fila.backoff(2), 200);
  assert.equal(fila.backoff(3), 400);
  assert.equal(fila.backoff(9), 1000, 'o backoff tem teto');
  avancar(199);
  assert.equal(fila.reivindicar('sampc'), null);
  avancar(1);
  assert.equal(fila.reivindicar('sampc')!.cerca, 3);
  atual = fila.obter(job.id);
  assert.equal(atual.tentativas, 3);
  assert.ok(fila.logs(job.id).some(l => /expirou sem heartbeat/.test(l.texto)));
});

test('limite de tentativas: depois da última tentativa, o lease vencido leva o job para "falhou"', () => {
  const { fila, avancar } = nova({ maxTentativas: 2 });
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  fila.reivindicar('sampc');
  avancar(1001);
  assert.equal(fila.obter(job.id).estado, 'pendente');
  avancar(100);
  fila.reivindicar('sampc');
  avancar(1001);
  const final = fila.obter(job.id);
  assert.equal(final.estado, 'falhou');
  assert.match(final.erro ?? '', /expirou/);
  assert.equal(fila.reivindicar('sampc'), null);
  assert.equal(fila.temTrabalho(), false);
  // Retentar zera as tentativas, mas a cerca continua crescendo.
  assert.equal(fila.retentar(job.id).tentativas, 0);
  assert.equal(fila.reivindicar('sampc')!.cerca, 3);
});

test('fencing: executor antigo não consegue heartbeat, log, falha nem conclusão depois de perder o lease', () => {
  const { fila, avancar } = nova();
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  const velho = fila.reivindicar('sampc-velho')!;
  avancar(1500);
  avancar(150);
  const novo = fila.reivindicar('sampc-novo')!;
  assert.equal(novo.cerca, velho.cerca + 1);
  const recusa = (acao: () => unknown) => assert.throws(acao, (e: unknown) => e instanceof ErroFila && e.status === 409 && e.codigo === 'lease_perdido');
  recusa(() => fila.heartbeat(job.id, velho.cerca, 0.9));
  recusa(() => fila.registrar(job.id, velho.cerca, 'sou eu'));
  recusa(() => fila.falhar(job.id, velho.cerca, 'erro'));
  recusa(() => fila.concluir(job.id, velho.cerca, relatorioValido(job.id)));
  assert.equal(fila.obter(job.id).saida, null, 'nada foi gravado pelo executor antigo');
  assert.equal(fila.obter(job.id).executor, 'sampc-novo');
  assert.equal(fila.concluir(job.id, novo.cerca, relatorioValido(job.id)).estado, 'concluido');
  recusa(() => fila.concluir(job.id, velho.cerca, relatorioValido(job.id, { nome: 'outro.mp4', caminho: 'C:\\x.mp4' })));
});

test('fencing: o mesmo executor atrasado, com lease vencido mas ainda não reivindicado por outro, também é recusado', () => {
  const { fila, avancar } = nova();
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  const c = fila.reivindicar('sampc')!;
  avancar(1001);
  assert.throws(() => fila.concluir(job.id, c.cerca, relatorioValido(job.id)), (e: unknown) => e instanceof ErroFila && e.status === 409);
  assert.equal(fila.obter(job.id).estado, 'pendente');
});

test('validação: o arquivo só fica disponível se duração, streams, codecs e áudio passarem; reprovado volta para a fila', () => {
  const { fila, avancar } = nova();
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  const c = fila.reivindicar('sampc')!;
  const semAudio = fila.concluir(job.id, c.cerca, relatorioValido(job.id, { streams: [{ tipo: 'video', codec: 'h264', largura: 1280, altura: 720 }] }));
  assert.equal(semAudio.estado, 'pendente');
  assert.equal(semAudio.saida, null);
  assert.match(semAudio.erro ?? '', /sem stream de áudio/);
  avancar(100);
  const c2 = fila.reivindicar('sampc')!;
  const bom = fila.concluir(job.id, c2.cerca, relatorioValido(job.id));
  assert.equal(bom.estado, 'concluido');
  assert.equal(bom.saida?.sha256, 'b'.repeat(64));
  assert.equal(bom.progresso, 1);
});

test('política: cada defeito do arquivo é apontado', () => {
  const ok = relatorioValido('abc12345');
  assert.deepEqual(problemasDoRelatorio(ok as never), []);
  const p = (extra: Record<string, unknown>, entradas: Record<string, unknown> = {}) => problemasDoRelatorio({ ...ok, ...extra } as never, entradas).join('|');
  assert.match(p({ duracao_s: 0.2 }), /abaixo do mínimo/);
  assert.match(p({ duracao_s: 10 }, { duracao_esperada_s: 42.7 }), /fora do esperado/);
  assert.equal(p({ duracao_s: 43.5 }, { duracao_esperada_s: 42.7 }), '');
  assert.match(p({ streams: [{ tipo: 'audio', codec: 'aac' }] }), /sem stream de vídeo/);
  assert.match(p({ streams: [{ tipo: 'video', codec: 'mpeg1video', largura: 10, altura: 10 }, { tipo: 'audio', codec: 'aac' }] }), /codec ou dimensões de vídeo/);
  assert.match(p({ streams: [{ tipo: 'video', codec: 'h264', largura: 10, altura: 10 }, { tipo: 'audio', codec: 'wmav2' }] }), /codec de áudio/);
  assert.match(p({ volume_medio_db: null }), /mudo/);
  assert.match(p({ volume_medio_db: -91 }), /mudo/);
  assert.match(p({ streams: [{ tipo: 'video', codec: 'h264', largura: 10, altura: 10 }, { tipo: 'audio', codec: 'aac', duracao_s: 3 }] }), /áudio muito mais curto/);
  assert.match(p({ nome: '../x.mp4' }), /nome de arquivo/);
  assert.match(p({ nome: 'C:\\x.mp4' }), /nome de arquivo/);
  assert.match(p({ sha256: 'zz' }), /sha256/);
  assert.match(p({ bytes: 0 }), /vazio/);
});

test('nunca sobrescreve: dois jobs não podem declarar o mesmo arquivo de saída', () => {
  const { fila } = nova();
  const a = fila.enfileirar('render', { projeto: 'p1' }).job;
  const b = fila.enfileirar('render', { projeto: 'p2' }).job;
  const ca = fila.reivindicar('x')!;
  fila.concluir(a.id, ca.cerca, relatorioValido(a.id));
  const cb = fila.reivindicar('x')!;
  const reprovado = fila.concluir(b.id, cb.cerca, relatorioValido(a.id));
  assert.equal(reprovado.estado, 'pendente');
  assert.match(reprovado.erro ?? '', /já pertence a outro job/);
});

test('cancelar e retentar; o executor que segue trabalhando num job cancelado recebe 409 "cancelado"', () => {
  const { fila } = nova();
  const { job } = fila.enfileirar('render', { projeto: 'p1' });
  const c = fila.reivindicar('x')!;
  assert.equal(fila.cancelar(job.id).estado, 'cancelado');
  assert.throws(() => fila.heartbeat(job.id, c.cerca), (e: unknown) => e instanceof ErroFila && e.status === 409 && e.codigo === 'cancelado');
  assert.equal(fila.temTrabalho(), false);
  assert.throws(() => fila.cancelar(job.id), /já está cancelado/);
  assert.equal(fila.retentar(job.id).estado, 'pendente');
  assert.equal(fila.temTrabalho(), true);
  assert.throws(() => fila.retentar(job.id), /Só job que falhou/);
});

test('falha informada pelo executor: backoff, e "definitivo" não tenta de novo', () => {
  const { fila } = nova();
  const a = fila.enfileirar('render', { projeto: 'a' }).job;
  const ca = fila.reivindicar('x')!;
  assert.equal(fila.falhar(a.id, ca.cerca, 'motor caiu').estado, 'pendente');
  const b = fila.enfileirar('render', { projeto: 'b' }).job;
  const cb = fila.reivindicar('x')!;
  assert.equal(cb.job.id, b.id, 'o job que falhou espera o backoff; o seguinte passa na frente');
  assert.equal(fila.falhar(b.id, cb.cerca, 'projeto inexistente', true).estado, 'falhou');
});

test('a fila usa o próprio SQLite: dados persistem entre instâncias do mesmo banco', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const pasta = mkdtempSync(join(tmpdir(), 'fila-sqlite-'));
  try {
    const arquivo = join(pasta, 'f.db');
    const db1 = new DatabaseSync(arquivo);
    const um = new FilaRender(db1);
    const { job } = um.enfileirar('render', { projeto: 'p' });
    const c = um.reivindicar('x')!;
    db1.close();
    const db2 = new DatabaseSync(arquivo);
    const dois = new FilaRender(db2);
    assert.equal(dois.obter(job.id).estado, 'executando');
    assert.equal(dois.obter(job.id).cerca, c.cerca);
    assert.equal(dois.enfileirar('render', { projeto: 'p' }).reaproveitado, true);
    db2.close();
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('modo ssh exige RENDER_SAMPC_BASE: sem a variável o Dashboard não sobe e diz o motivo (sem caminho padrão)', async () => {
  const { criarRender } = await import('../src/morph/render.js');
  const db = new DatabaseSync(':memory:');
  assert.throws(() => criarRender(db, 4411, tmpdir(), { RENDER_EXECUTOR: 'ssh', RENDER_SSH_ALVO: 'alvo-teste' }), /RENDER_SAMPC_BASE/);
  assert.throws(() => criarRender(db, 4411, tmpdir(), { RENDER_EXECUTOR: 'ssh', RENDER_SAMPC_BASE: 'D:\\base' }), /RENDER_SSH_ALVO/);
  assert.equal(criarRender(db, 4411, tmpdir(), { RENDER_EXECUTOR: 'ssh', RENDER_SSH_ALVO: 'alvo-teste', RENDER_SAMPC_BASE: 'D:\\base' }).modo, 'ssh');
  db.close();
});

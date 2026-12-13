import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';

// render.mjs é um script de topo (lê argv e abre o Chrome): o teste extrai só o bloco de diagnóstico marcado e o executa isolado.
const fonte = resolve('engine', 'motor-morph', 'motor_html', 'render.mjs');
const carregar = async (): Promise<(e: unknown) => string> => {
  const texto = await readFile(fonte, 'utf8');
  const m = /\/\/ diag-erro:inicio\r?\n([\s\S]*?)\/\/ diag-erro:fim/.exec(texto);
  assert.ok(m, 'bloco diag-erro ausente em render.mjs');
  return new Function(`${m[1]}\nreturn descreverErro;`)() as (e: unknown) => string;
};

test('Waiting failed genérico preserva a cause, redigida e limitada', async () => {
  const descreverErro = await carregar();
  const causa = new Error(
    'Protocol error (Runtime.callFunctionOn): Target closed. Authorization: Bearer abc123SEGREDO456 ' +
      'url=http://u:senha1@127.0.0.1:1/x?token=tok999&ok=1 chave sk-ABCDEFGHIJKLMNOP1234 em C:\\Users\\Fulano\\x ' +
      'y'.repeat(2000)
  );
  const geral = new Error('Waiting failed', { cause: causa });
  const saida = descreverErro(geral);
  assert.equal(typeof saida, 'string');
  assert.ok(saida.startsWith('Waiting failed | causa: Protocol error'), saida);
  assert.ok(saida.includes('Target closed'));
  for (const segredo of ['abc123SEGREDO456', 'senha1', 'tok999', 'sk-ABCDEFGHIJKLMNOP1234', 'Fulano']) {
    assert.ok(!saida.includes(segredo), `vazou ${segredo}`);
  }
  assert.ok(saida.includes('[redigido]'));
  assert.ok(saida.length <= 'Waiting failed | causa: '.length + 300, `tamanho ${saida.length}`);
});

test('sem cause a forma é a de antes; mensagem longa segue em 400 caracteres', async () => {
  const descreverErro = await carregar();
  assert.equal(descreverErro(new Error('o Chrome não pintou o canvas em 5 s')), 'o Chrome não pintou o canvas em 5 s');
  assert.equal(descreverErro(new Error('x'.repeat(900))).length, 400);
  assert.equal(descreverErro('falha crua'), 'falha crua');
});

test('cadeia circular, não-Error e profundidade são tratadas sem travar', async () => {
  const descreverErro = await carregar();
  const a = new Error('A') as Error & { cause?: unknown };
  const b = new Error('B', { cause: a });
  a.cause = b;
  assert.equal(descreverErro(a), 'A | causa: B <- A');
  assert.equal(descreverErro(new Error('geral', { cause: { codigo: 7 } })), 'geral | causa: {"codigo":7}');
  const fundo = new Error('n0', { cause: new Error('n1', { cause: new Error('n2', { cause: new Error('n3', { cause: new Error('n4') }) }) }) });
  assert.equal(descreverErro(fundo), 'n0 | causa: n1 <- n2 <- n3');
});

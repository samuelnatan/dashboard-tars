import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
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
  const bearer = 'abc123' + 'SEGREDO456';
  const senha = 'senha' + '1';
  const token = 'tok' + '999';
  const chave = 'sk-' + 'ABCDEFGHIJKLMNOP1234';
  const usuario = 'Fula' + 'no';
  const causa = new Error(
    `Protocol error (Runtime.callFunctionOn): Target closed. Authorization: Bearer ${bearer} ` +
      `url=http://u:${senha}@127.0.0.1:1/x?token=${token}&ok=1 chave ${chave} em C:\\Users\\${usuario}\\x ` +
      'y'.repeat(2000)
  );
  const geral = new Error('Waiting failed', { cause: causa });
  const saida = descreverErro(geral);
  assert.equal(typeof saida, 'string');
  assert.ok(saida.startsWith('Waiting failed | causa: Protocol error'), saida);
  assert.ok(saida.includes('Target closed'));
  for (const segredo of [bearer, senha, token, chave, usuario]) {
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

test('cause JSON não-Error redige valor estruturado e conserva campo comum', async () => {
  const segredo = 'valor' + 'Falso'.repeat(4);
  const saida = (await carregar())(new Error('falha', { cause: { token: segredo, codigo: 7 } }));
  assert.ok(!saida.includes(segredo), saida);
  assert.match(saida, /"codigo":7/);
});

for (const [regra, entrada] of [
  ['header Authorization', (s: string) => `Authorization: ${s} detalhe`],
  ['header JSON', (s: string) => JSON.stringify({ headers: { 'x-api-key': s }, codigo: 7 })],
  ['Cookie com múltiplos valores', (s: string) => `Cookie: sid=${s}; outro=${s}`],
  ['URL com credenciais', (s: string) => `https://usuario:${s}@example.invalid/x`],
  ['query token', (s: string) => `https://example.invalid/x?token=${s}&ok=1`],
  ['Bearer', (s: string) => `Bearer ${s}`],
  ['Basic', (s: string) => `Basic ${s}`],
  ['caminho Windows', (s: string) => `C:\\Users\\${s}\\arquivo`],
  ['caminho Unix', (s: string) => `/home/${s}/arquivo`],
] as const) {
  test(`redação isolada: ${regra}`, async () => {
    const segredo = 'marcador' + 'Falso'.repeat(3);
    const saida = (await carregar())(new Error(entrada(segredo)));
    assert.ok(!saida.includes(segredo), regra);
    assert.ok(saida.includes('[redigido]') || saida.includes('[usuario]'), regra);
  });
}

test('scripts dos estilos afetados e render têm identificadores válidos e sintaxe JavaScript', async () => {
  const raiz = resolve('engine', 'motor-morph');
  const { readdir } = await import('node:fs/promises');
  const estilos = ['_comum', 'hyperframes.vignelli', 'hyperframes.warm-grain', 'lemo.archive-lighttable', 'lemo.kino-montage', 'lemo.satellite-briefing', 'herk.vox-explainer', 'mg15.12-aurora-glass'];
  const arquivos: string[] = [fonte];
  async function coletar(dir: string): Promise<void> {
    for (const item of await readdir(dir, { withFileTypes: true })) {
      const alvo = resolve(dir, item.name);
      if (item.isDirectory()) await coletar(alvo);
      else if (/\.(?:js|mjs|html)$/.test(item.name)) arquivos.push(alvo);
    }
  }
  for (const estilo of estilos) await coletar(resolve(raiz, 'motion_pacotes', estilo));
  for (const arquivo of arquivos) {
    const conteudo = await readFile(arquivo, 'utf8');
    const scripts = arquivo.endsWith('.html') ? [...conteudo.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1] ?? '') : [conteudo];
    for (const script of scripts) {
      assert.doesNotMatch(script, /\bwindow\.MOTOR\s+MORPH\b/, arquivo);
      if (!script.trim()) continue;
      const check = arquivo === fonte
        ? spawnSync(process.execPath, ['--check', arquivo], { encoding: 'utf8' })
        : spawnSync(process.execPath, ['--input-type=module', '--check', '-'], { input: script, encoding: 'utf8' });
      assert.equal(check.status, 0, `${arquivo}: ${check.stderr}`);
    }
  }
});

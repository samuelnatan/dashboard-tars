import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { test } from 'node:test';

interface Ponteiro { papel: string; caminho: string }
interface Item { id: string; nome: string; estado: string; canal_criado: boolean; producao_iniciada: boolean; linear: { origem: string; revalidacao: string }; ponteiros: Ponteiro[] }
const raizRepo = resolve(import.meta.dirname, '..', '..', '..');
const backlog = JSON.parse(readFileSync(join(raizRepo, 'docs', 'morph', 'backlog-editorial.json'), 'utf8')) as { schema: string; itens: Item[] };
const doc = readFileSync(join(raizRepo, 'docs', 'morph', '20-backlog-editorial.md'), 'utf8');

test('backlog editorial: Prevenidos Perú registrado sem canal nem produção, com revalidação ligada', () => {
  assert.equal(backlog.schema, 'morph-backlog-editorial-v1');
  const item = backlog.itens.find(i => i.id === 'prevenidos-peru');
  assert.ok(item);
  assert.equal(item.estado, 'backlog');
  assert.equal(item.canal_criado, false);
  assert.equal(item.producao_iniciada, false);
  assert.equal(item.linear.origem, 'OCE-77');
  assert.match(item.linear.revalidacao, /^OCE-\d+$/);
  assert.ok(doc.includes(item.linear.revalidacao), 'o documento cita a issue de revalidação');
});

test('backlog editorial: ponteiros são relativos à raiz do TARS-BRAIN, sem caminho pessoal, sem duplicata e citados no documento', () => {
  for (const item of backlog.itens) {
    assert.ok(item.ponteiros.length > 0);
    const vistos = new Set<string>();
    for (const p of item.ponteiros) {
      assert.ok(!isAbsolute(p.caminho) && !/^[A-Za-z]:/.test(p.caminho) && !p.caminho.includes('\\'), `relativo e com "/": ${p.caminho}`);
      assert.ok(!p.caminho.split('/').includes('..') && !/Users|Sam|^\//.test(p.caminho), `sem caminho pessoal: ${p.caminho}`);
      assert.ok(!vistos.has(p.caminho), `duplicado: ${p.caminho}`);
      vistos.add(p.caminho);
      assert.ok(doc.includes(`\`${p.caminho}\``), `o documento cita ${p.caminho}`);
    }
  }
});

// Com o TARS-BRAIN real disponível, cada ponteiro tem de existir e ser arquivo. No CI (sem a raiz), o teste é pulado.
const brain = process.env.MORPH_BRAIN_REAL || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
const disponivel = brain !== '' && existsSync(join(brain, '02-projetos', 'CANAIS'));
test('backlog editorial: todo ponteiro existe no TARS-BRAIN real', { skip: !disponivel && 'TARS-BRAIN real indisponível' }, () => {
  for (const item of backlog.itens) {
    for (const p of item.ponteiros) {
      const alvo = join(brain, ...p.caminho.split('/'));
      assert.ok(existsSync(alvo) && statSync(alvo).isFile(), `ponteiro ausente no TARS-BRAIN: ${p.caminho}`);
      assert.ok(statSync(alvo).size > 0, `ponteiro vazio: ${p.caminho}`);
    }
  }
});

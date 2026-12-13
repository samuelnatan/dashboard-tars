import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';

const repo = resolve(process.cwd());
const motor = join(repo, 'engine', 'motor-morph');
const LEGAIS = (rel: string) => rel === 'LICENCAS.md' || rel === 'LICENSE.md' || rel.startsWith('licencas/') || rel === 'MANIFESTO.json';

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap(nome => {
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? (nome === '__pycache__' ? [] : arquivos(caminho)) : [caminho];
  });
}
const todos = arquivos(motor).map(c => ({ rel: relative(motor, c).split('\\').join('/'), caminho: c })).filter(a => !LEGAIS(a.rel));

test('OmniVoice e vitrine paga não existem no motor importado (grep em nomes e conteúdo)', () => {
  assert.ok(todos.length > 300, 'a árvore do motor está presente');
  const nomes = todos.filter(a => /omni-?voice|vitrine/i.test(a.rel)).map(a => a.rel);
  assert.deepEqual(nomes, [], 'nenhum caminho de arquivo cita OmniVoice ou vitrine');
  const textos = todos.filter(a => /\.(py|ps1|bat|json|txt|md|js|jsx|css|html|cfg|toml|yml|yaml|pyw)$/i.test(a.rel))
    .filter(a => /omni-?voice|vitrine/i.test(readFileSync(a.caminho, 'utf8'))).map(a => a.rel);
  assert.deepEqual(textos, [], 'nenhum conteúdo cita OmniVoice ou vitrine (fora dos avisos legais intactos)');
});

test('instalador, modelos e dependências não instalam nem baixam OmniVoice', () => {
  const instalador = todos.filter(a => a.rel.startsWith('instalador/'));
  assert.ok(instalador.length >= 5);
  const lixo = ['venv_omnivoice', 'requisitos_omnivoice', 'k2-fsa', 'omnivoice', 'vozes-prontas'];
  for (const a of instalador) {
    const texto = readFileSync(a.caminho, 'utf8').toLowerCase();
    for (const termo of lixo) assert.ok(!texto.includes(termo), `${a.rel} cita ${termo}`);
  }
  const modelos = readFileSync(join(motor, 'instalador', 'baixar_modelos.py'), 'utf8');
  assert.match(modelos, /openai\/whisper-large-v3-turbo/, 'o Whisper dos tempos continua sendo baixado');
  assert.ok(!/k2-fsa/.test(modelos));
  for (const req of todos.filter(a => /(^|\/)(requirements|requisitos)[^/]*\.txt$/.test(a.rel))) {
    assert.ok(!/omnivoice/i.test(readFileSync(req.caminho, 'utf8')), `${req.rel} lista OmniVoice`);
  }
  assert.ok(!todos.some(a => /requisitos_omnivoice|vozes-prontas/.test(a.rel)));
});

test('o relatório de resíduos da importação está zerado', () => {
  const r = JSON.parse(readFileSync(join(repo, 'scripts', 'morph-import', 'RESIDUOS.json'), 'utf8')) as Record<string, Record<string, number>>;
  assert.deepEqual(r, { omnivoice: {}, vitrine: {} });
});

test('importando o motor de verdade: sem módulo OmniVoice, voz local recusada e Fish só com reference_id (sem clonar)', t => {
  const candidatos = [process.env.MORPH_PYTHON, 'python3', 'python'].filter((x): x is string => Boolean(x));
  for (const py of candidatos) {
    // Um "python" que não imprime a versão (ausente, atalho da loja do Windows, quebrado) não conta como Python instalado.
    const sonda = spawnSync(py, ['--version'], { encoding: 'utf8', timeout: 60_000 });
    if (sonda.error || sonda.status !== 0 || !/^Python 3\.\d+/.test(`${sonda.stdout}${sonda.stderr}`.trim())) continue;
    const r = spawnSync(py, ['-X', 'utf8', '-I', join(repo, 'server', 'test', 'fixtures', 'engine_sem_omnivoice.py'), motor], { encoding: 'utf8', timeout: 300_000 }); // folga para a suíte inteira rodando em paralelo
    if (r.error) continue; // este Python não existe
    if (r.status === 3) { t.skip(`dependências do motor ausentes em ${py}: ${r.stdout.trim()}`); return; }
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /"ok": true/);
    return;
  }
  t.skip('nenhum Python 3 utilizável (defina MORPH_PYTHON); o teste exige o Python do motor');
});

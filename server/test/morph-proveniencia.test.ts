import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';

const repo = resolve(process.cwd());

const PERMITIDOS_ORIGEM_EXTERNA = new Set([
  'web/src/dados/provenienciaMorph.ts',
  'web/src/telas/ProvenienciaLicencas.tsx',
  'web/src/telas/ProvenienciaLicencas.test.tsx',
  'web/src/lib/morphTimelineGestures.ts',
  'web/src/lib/morphTimelineGestures.test.ts',
]);

const TERMOS_EXTERNOS = /pandora|pandorinha|suaviiiii|sidsuavi|\bsuavi\b|marlene/i;
const ARQUIVOS_TEXTO = /\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|md|svg)$/i;

function listarArquivos(pasta: string): string[] {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).flatMap((nome) => {
    if (nome === 'node_modules' || nome === 'dist' || nome === '.git') return [];
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? listarArquivos(caminho) : [caminho];
  });
}

test('varredura limita referências externas à página técnica e ao adaptador MORPH com proveniência', () => {
  const raizes = [join(repo, 'web'), join(repo, 'shared'), join(repo, 'server', 'src')];
  const violacoesNome: string[] = [];
  const violacoesConteudo: string[] = [];

  for (const raiz of raizes) {
    for (const arquivo of listarArquivos(raiz)) {
      const rel = relative(repo, arquivo).split('\\').join('/');
      if (PERMITIDOS_ORIGEM_EXTERNA.has(rel)) continue;
      if (TERMOS_EXTERNOS.test(rel) || /mascote/i.test(rel)) violacoesNome.push(rel);
      if (!ARQUIVOS_TEXTO.test(rel)) continue;
      const texto = readFileSync(arquivo, 'utf8');
      const linhas = texto.split(/\r?\n/);
      linhas.forEach((linha, indice) => {
        if (TERMOS_EXTERNOS.test(linha)) {
          violacoesConteudo.push(`${rel}:${indice + 1}`);
        }
      });
    }
  }

  assert.deepEqual(violacoesNome, [], 'nenhum caminho em web/, shared/ ou server/src/ pode conter marca ou mascote externos');
  assert.deepEqual(violacoesConteudo, [], 'nenhum arquivo fora da página técnica de proveniência pode citar marca ou criador externos');
});

test('pacotes de motion do motor importado, documentos legais e fronteira de UI estão 100% cobertos', () => {
  const motor = join(repo, 'engine', 'motor-morph');
  const pastaPacotes = join(motor, 'motion_pacotes');
  const licencas = readFileSync(join(motor, 'LICENCAS.md'), 'utf8');
  const dadosProv = readFileSync(join(repo, 'web', 'src', 'dados', 'provenienciaMorph.ts'), 'utf8');
  const fronteiraDoc = readFileSync(join(repo, 'docs', 'morph', '33-fronteira-ui-telas.md'), 'utf8');

  assert.ok(existsSync(join(motor, 'LICENSE.md')));
  assert.ok(existsSync(join(motor, 'licencas', 'GSAP.md')));

  const pastasPacotes = readdirSync(pastaPacotes)
    .filter((nome) => !nome.startsWith('_') && statSync(join(pastaPacotes, nome)).isDirectory())
    .sort();
  assert.equal(pastasPacotes.length, 18, 'os 18 pacotes de motion estão presentes');

  for (const pasta of pastasPacotes) {
    const idOriginal = pasta.replace(/^motor_morph\./, 'pandora.');
    assert.ok(licencas.includes(idOriginal), `LICENCAS.md cobre ${idOriginal}`);
    assert.ok(dadosProv.includes(idOriginal), `inventário web cobre ${idOriginal}`);
  }

  // Garante que GSAP e three.js não entraram no bundle do Dashboard
  const webPkg = JSON.parse(readFileSync(join(repo, 'web', 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  assert.equal(webPkg.dependencies?.gsap, undefined);
  assert.equal(webPkg.dependencies?.three, undefined);
  assert.equal(webPkg.devDependencies?.gsap, undefined);

  // Garante que todas as 31 áreas em MANIFESTO.json (interface/telas_partes/*.json) estão decididas no doc de fronteira
  const manifesto = JSON.parse(readFileSync(join(motor, 'MANIFESTO.json'), 'utf8')) as {
    arquivos: { origem: string }[];
  };
  const areas = manifesto.arquivos
    .map((a) => /^interface\/telas_partes\/([^/_][^/]*)\.json$/.exec(a.origem)?.[1])
    .filter((x): x is string => Boolean(x));
  assert.ok(areas.length >= 30, 'lista de áreas externas extraída do MANIFESTO.json');
  for (const area of areas) {
    assert.ok(fronteiraDoc.includes(`\`${area}\``), `doc de fronteira decide sobre a área ${area}`);
  }
});

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { jardimId, lerCanais } from '../src/canais.js';
import { lerLowTicket } from '../src/lowticket.js';

async function fonte(t: TestContext) {
  const raiz = await mkdtemp(join(tmpdir(), 'painel-brain-'));
  t.after(() => rm(raiz, { recursive: true, force: true }));
  async function gravar(caminho: string, texto: string) {
    const arquivo = join(raiz, '02-projetos', caminho);
    await mkdir(dirname(arquivo), { recursive: true });
    await writeFile(arquivo, texto);
  }
  return { raiz, gravar };
}

test('o piloto exige evidência pública e expõe só o resumo do manifesto e das skills', async t => {
  const { raiz, gravar } = await fonte(t);
  const caminho = 'CANAIS/' + jardimId + '/episodios/01-teste-da-mao/episodio.json';
  const episodio = {
    schema_version: 1, episode_id: 'jvc-ep001', channel_id: 'jardim-vertical-em-casa',
    title: 'Episódio de teste', production_status: 'finalizado',
    publication: { status: 'publicado', date: '2026-11-25', url: 'https://drive.google.com/private' },
    docs: { private: 'arquivo-privado.md' },
  };
  await gravar(caminho, JSON.stringify(episodio));
  await gravar('CANAIS/_projeto.md', '---\nprojetos: []\n---\n');
  await gravar('CANAIS/.agents/skills/jardim-roteiro/SKILL.md', '---\nname: jardim-roteiro\n---\nInstrução privada');
  await gravar('CANAIS/' + jardimId + '/planejamento/ESTEIRA-01-A-10.md',
    '### 02 · Espaço\n- **Título escolhido.** Exemplo\n- **Próxima decisão.** Confirmar suporte\n');
  await gravar('CANAIS/' + jardimId + '/episodios/01-teste-da-mao/integral-v006/planejamento/PLANO-CTA-V006.md',
    'CTA vinculado a 08-jardim-vertical.\n');
  const { piloto } = await lerCanais(raiz);
  assert.equal(piloto.episodio.producao, 'finalizado');
  assert.equal(piloto.episodio.publicado, false);
  assert.equal(piloto.episodio.url, null);
  assert.equal(piloto.fluxo.length, 7);
  assert.equal(piloto.fluxo.find(e => e.skill === 'jardim-roteiro')?.disponivel, true);
  assert.equal(piloto.proximoEpisodio?.titulo, 'Exemplo');
  assert.equal(piloto.proximoEpisodio?.decisao, 'Confirmar suporte');
  assert.equal(piloto.ofertaCta, '08-jardim-vertical');
  assert.doesNotMatch(JSON.stringify(piloto), /arquivo-privado|Instrução privada/);
  episodio.publication.url = 'https://youtu.be/teste';
  await gravar(caminho, JSON.stringify(episodio));
  assert.equal((await lerCanais(raiz)).piloto.episodio.publicado, true);
});

test('LowTicket mantém versões distintas e não devolve notas, evidências ou preços', async t => {
  const { raiz, gravar } = await fonte(t);
  await gravar('LOWTICKET/_projeto.md', [
    '---', 'projetos:', '  - id: 06-canelas-glp1', '    nome: Oferta 06',
    '    versao_atual: v1', '    observacoes: Informação privada',
    'ofertas_historico: [08-jardim-vertical]', '---', '',
  ].join('\n'));
  await gravar('LOWTICKET/06-cozinha-da-caneta/v2/STATUS.md',
    '| G4 | em produção | endereço privado |\n\nPreço registrado: R$ 27');
  const dados = await lerLowTicket(raiz);
  assert.equal(dados.ofertas[0]?.versaoCadastro, 'v1');
  assert.equal(dados.ofertas[0]?.versaoDocumentada, 'v2');
  assert.deepEqual(dados.ofertas[0]?.gates, [{ rotulo: 'G4', estado: 'em produção' }]);
  assert.deepEqual(dados.historico, ['08-jardim-vertical']);
  assert.doesNotMatch(JSON.stringify(dados), /privad[ao]|R\$ 27/);
});

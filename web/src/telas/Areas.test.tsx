import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { Brain, EstadoPainel } from '../dados/contrato';
import { renderizarApp } from '../teste/renderizar';

const brainFixture: Brain = {
  canais: {
    erro: false,
    dados: {
      piloto: {
        id: '04-jardim-vertical-em-casa',
        nome: 'Jardim Vertical em Casa',
        workspace: 'YT | Jardim Vertical',
        episodio: {
          titulo: 'Sua parede recebe luz suficiente para plantas?',
          producao: 'finalizado',
          publicado: false,
          data: null,
          url: null,
          versao: 'v006',
          revisao: 'rev02',
        },
        fluxo: [
          { nome: 'Briefing e capa', skill: 'jardim-briefing', disponivel: true, evidencia: 'Briefing registrado.' },
          { nome: 'Roteiro', skill: 'jardim-roteiro', disponivel: true, evidencia: 'Roteiro aprovado.' },
        ],
        proximoEpisodio: {
          titulo: 'Jardim Vertical sem Furar a Parede',
          decisao: 'Confirmar o suporte disponível.',
        },
        ofertaCta: '08-jardim-vertical',
      },
      catalogo: [
        { id: '01-max-runs-ads', nome: 'Max Runs Ads', estado: 'bloqueado_briefing', projetoId: null },
      ],
    },
  },
  lowticket: {
    erro: false,
    dados: {
      ofertas: [
        {
          id: '06-canelas-glp1',
          nome: 'Canetas GLP-1 (v1)',
          estado: 'planejamento',
          proximoPasso: 'Validar oferta',
          versaoCadastro: 'v1',
          projetoId: 'p-glp1',
          versaoDocumentada: 'v2',
          gates: [{ rotulo: 'G4', estado: 'em produção' }],
        },
      ],
      historico: ['08-jardim-vertical'],
    },
  },
};

function comBrain(e: EstadoPainel) {
  e.brain = brainFixture;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '#/';
});

it('renders Canais with existing YouTube/EP04 view and read-only pipeline summary', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ configured: false, channels: [] })))));
  renderizarApp(comBrain, '#/canais');
  expect(await screen.findByRole('heading', { name: 'Canais do YouTube' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Pipeline do Jardim Vertical' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Max Runs Ads' })).toHaveAttribute('href', '#/canais/01-max-runs-ads');
});

it('renders Jardim Vertical detail with EP01, EP02 decision, skills and CTA link', async () => {
  renderizarApp(comBrain, '#/canais/04-jardim-vertical-em-casa');
  expect(await screen.findByRole('heading', { name: 'Jardim Vertical em Casa' })).toBeInTheDocument();
  expect(screen.getByText('Confirmar o suporte disponível.')).toBeInTheDocument();
  expect(screen.getByText('jardim-roteiro')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '08 Jardim Vertical' })).toHaveAttribute('href', '#/lowticket/08-jardim-vertical');
});

it('opens the narrated MORPH script and runs its QA from the channel detail using current HTTP contracts', async () => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const script = '# Episódio 1\n\n## B0 Gancho\n\nVocê já tentou regar?';
  const base = '/api/morph/roteiros/jardim-vertical-em-casa/ep001';
  const qa = {
    contract: 'morph-qa-roteiro', schema_version: 1, canal: 'jardim-vertical-em-casa', episodio: 'ep001',
    caminho: 'episodios/ep001/roteiro/ROTEIRO-NARRADO.md', sha256: 'a'.repeat(64), veredito: 'aprovado', nota: 100,
    palavras: 5, blocos: 1, duracaoFalaS: 3, criterios: {}, dna: null, revisaoHumana: [], avaliadoEm: '2026-12-13T00:00:00Z',
  };
  const chamadas: { url: string; method: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input); const method = init?.method ?? 'GET'; chamadas.push({ url, method });
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'jardim-vertical-em-casa', nome: 'Jardim Vertical em Casa' }] });
    if (url.endsWith('/episodios')) return Response.json({ episodios: [{ episodio: 'ep001', titulo: 'Episódio 1' }] });
    if (url === base) return Response.json({ canal: 'jardim-vertical-em-casa', episodio: 'ep001', titulo: 'Episódio 1',
      narrado: { caminho: 'episodios/ep001/roteiro/ROTEIRO-NARRADO.md', sha256: 'a'.repeat(64), bytes: script.length, modificadoEm: '2026-12-13T00:00:00Z' },
      estrutura: null, api: { narrado: `${base}/narrado`, estrutura: null } });
    if (url === `${base}/narrado`) return new Response(script);
    if (url === `${base}/qa` && method === 'POST') return Response.json(qa);
    return new Response('', { status: 404 });
  }));
  renderizarApp(comBrain, '#/canais/04-jardim-vertical-em-casa');
  const user = userEvent.setup();
  await screen.findByRole('button', { name: 'Rodar QA' });
  await user.click(screen.getByRole('button', { name: 'Rodar QA' }));
  expect(await screen.findByText('QA aprovado · nota 100/100 · sinal informativo; não aprova o portão.')).toBeInTheDocument();
  expect(chamadas).toContainEqual({ url: `${base}/qa`, method: 'POST' });

  await user.click(screen.getByRole('button', { name: 'Abrir roteiro' }));
  const leitor = await screen.findByRole('dialog', { name: 'Leitor de documentos' });
  expect(leitor).toBeInTheDocument();
  expect(await within(leitor).findByRole('heading', { name: 'Episódio 1' })).toBeInTheDocument();
  expect(chamadas).toContainEqual({ url: `${base}/narrado`, method: 'GET' });
});

it('renders LowTicket list, offer G0-G9 detail with version mismatch, and historical CTA link', async () => {
  renderizarApp(comBrain, '#/lowticket');
  expect(await screen.findByText(/GGCheckout sem fonte de leitura configurada/i)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'LowTicket' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Canetas GLP-1 (v1)' })).toHaveAttribute('href', '#/lowticket/06-canelas-glp1');

  cleanup();
  renderizarApp(comBrain, '#/lowticket/06-canelas-glp1');
  expect(await screen.findByText('A versão documentada difere da versão no cadastro.')).toBeInTheDocument();
  expect(screen.getByText('G4')).toBeInTheDocument();
  expect(screen.getByText('em produção')).toBeInTheDocument();

  cleanup();
  renderizarApp(comBrain, '#/lowticket/08-jardim-vertical');
  expect(await screen.findByRole('link', { name: 'Jardim Vertical em Casa' })).toHaveAttribute('href', '#/canais/04-jardim-vertical-em-casa');
});

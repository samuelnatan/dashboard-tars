import { cleanup, screen } from '@testing-library/react';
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

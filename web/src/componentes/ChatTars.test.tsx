import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { publicarReferencias } from '../lib/chatContexto';
import { ChatTars } from './ChatTars';

let limpar: (() => void) | null = null;
afterEach(() => { cleanup(); limpar?.(); limpar = null; vi.unstubAllGlobals(); });

const REFS = [
  { tipo: 'canal' as const, valor: 'canal-a', rotulo: 'Canal A' },
  { tipo: 'video' as const, valor: 'ep-001' },
  { tipo: 'cena' as const, valor: '2' },
  { tipo: 'estilo' as const, valor: 'nao-marcado' },
];

function instalar(mobile = false) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: mobile && q.includes('max-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  const envios: Record<string, unknown>[] = [];
  const mensagens: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const metodo = init?.method ?? 'GET';
    if (url === '/api/morph/chat/estado') return Response.json({ modo: 'orca', respostaDisponivel: true, limite: 'O pedido vai ao Item do vídeo no TARS.' });
    if (url === '/api/morph/chat/conversas' && metodo === 'GET') return Response.json({ conversas: [{ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length }] });
    if (url === '/api/morph/chat/conversas/c1' && metodo === 'GET') return Response.json({ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length, mensagensLista: mensagens, referenciasAtuais: [] });
    if (url === '/api/morph/chat/conversas/c1/mensagens' && metodo === 'POST') {
      const corpo = JSON.parse(String(init?.body)); envios.push(corpo);
      mensagens.push({ id: 'm1', conversaId: 'c1', texto: corpo.texto, modo: 'orca', estado: 'enviada', referencias: corpo.referencias, item: 201, modelo: null, detalhe: null, criadaEm: '' });
      return Response.json({}, { status: 202 });
    }
    return Response.json({ erro: 'rota' }, { status: 404 });
  }));
  return envios;
}

beforeEach(() => { limpar = publicarReferencias('teste', REFS); });

it('abre e recolhe a gaveta no desktop, devolvendo o foco à alça', async () => {
  instalar(false);
  render(<ChatTars />);
  const alca = screen.getByRole('button', { name: /chat tars/i });
  expect(alca).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByLabelText('Chat contextual TARS')).toBeNull();
  fireEvent.click(alca);
  const gaveta = await screen.findByLabelText('Chat contextual TARS');
  expect(gaveta).toHaveAttribute('data-modo', 'gaveta');
  expect(gaveta).not.toHaveAttribute('aria-modal');
  expect(alca).toHaveAttribute('aria-expanded', 'true');
  expect(await screen.findByText(/Orca Mode/)).toBeInTheDocument();
  fireEvent.click(within(gaveta).getByRole('button', { name: 'Fechar chat' }));
  expect(screen.queryByLabelText('Chat contextual TARS')).toBeNull();
  expect(alca).toHaveFocus();
  fireEvent.click(alca); await screen.findByLabelText('Chat contextual TARS');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByLabelText('Chat contextual TARS')).toBeNull();
});

it('no celular vira folha de tela cheia (diálogo modal)', async () => {
  instalar(true);
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  const folha = await screen.findByRole('dialog', { name: 'Chat contextual TARS' });
  expect(folha).toHaveAttribute('data-modo', 'folha');
  expect(folha).toHaveAttribute('aria-modal', 'true');
});

it('envia somente as referências marcadas e mostra o histórico persistido', async () => {
  const envios = instalar(false);
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  await screen.findByText(/Orca Mode/);
  const caixas = screen.getAllByRole('checkbox');
  expect(caixas).toHaveLength(4);
  expect(caixas.every(c => !(c as HTMLInputElement).checked)).toBe(true); // nada vai por padrão
  fireEvent.click(screen.getByLabelText('Vídeo: ep-001'));
  fireEvent.click(screen.getByLabelText('Cena: 2'));
  expect(screen.getByText('Referências enviadas (2)')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'Reduza o movimento' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /enviar ao tars/i })); });
  await waitFor(() => expect(envios).toHaveLength(1));
  expect(envios[0]).toEqual({ texto: 'Reduza o movimento', referencias: [{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2' }], confirmado: true });
  expect(JSON.stringify(envios[0])).not.toMatch(/canal-a|nao-marcado/);
  expect(await screen.findByText('Enviado ao TARS (Item #201)')).toBeInTheDocument();
});

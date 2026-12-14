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

interface Cenario { mobile?: boolean; envio?: { status: number; erro: string; estado?: string; detalhe?: string }; modo?: 'orca' | 'standalone' }

function instalar(c: Cenario = {}) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: Boolean(c.mobile) && q.includes('max-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  const modo = c.modo ?? 'orca';
  const envios: Record<string, unknown>[] = [];
  const sincronizacoes: string[] = [];
  const mensagens: Record<string, unknown>[] = [];
  const estado = { responder: false };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const metodo = init?.method ?? 'GET';
    const conversa = () => ({ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length, mensagensLista: mensagens, referenciasAtuais: [] });
    if (url === '/api/morph/chat/estado') return Response.json({ modo, respostaDisponivel: true, limite: modo === 'orca' ? 'O pedido vai ao Item do vídeo no TARS.' : 'Standalone: CLI direta.' });
    if (url === '/api/morph/chat/conversas' && metodo === 'GET') return Response.json({ conversas: [{ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length }] });
    if (url === '/api/morph/chat/conversas/c1' && metodo === 'GET') return Response.json(conversa());
    if (url === '/api/morph/chat/conversas/c1/sincronizar' && metodo === 'POST') {
      sincronizacoes.push(url);
      if (estado.responder) {
        const m = mensagens[0]!; m.estado = 'respondida';
        m.respostas = [{ id: 'r1', origem: modo === 'orca' ? 'tars' : 'standalone', texto: 'Reduza o zoom para 60%.', recebidaEm: '' }];
      }
      return Response.json(conversa());
    }
    if (url === '/api/morph/chat/conversas/c1/mensagens' && metodo === 'POST') {
      const corpo = JSON.parse(String(init?.body)); envios.push(corpo);
      const falha = c.envio;
      mensagens.push({ id: 'm1', conversaId: 'c1', texto: corpo.texto, modo, estado: falha ? (falha.estado ?? 'falhou') : 'enviada', referencias: corpo.referencias, item: modo === 'orca' ? 201 : null, modelo: null, detalhe: falha?.detalhe ?? null, execucaoId: null, respostas: [], criadaEm: '' });
      return falha ? Response.json({ erro: falha.erro }, { status: falha.status }) : Response.json({}, { status: 202 });
    }
    return Response.json({ erro: 'rota' }, { status: 404 });
  }));
  return { envios, sincronizacoes, estado };
}

async function enviarMensagem(texto = 'Reduza o movimento') {
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  await waitFor(() => expect(document.querySelector('.chat-tars__modo')).not.toBeNull());
  fireEvent.click(screen.getByLabelText('Vídeo: ep-001'));
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: texto } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /enviar ao tars/i })); });
}

beforeEach(() => { limpar = publicarReferencias('teste', REFS); });

it('abre e recolhe a gaveta no desktop, devolvendo o foco à alça', async () => {
  instalar();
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
  instalar({ mobile: true });
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  const folha = await screen.findByRole('dialog', { name: 'Chat contextual TARS' });
  expect(folha).toHaveAttribute('data-modo', 'folha');
  expect(folha).toHaveAttribute('aria-modal', 'true');
});

it('envia somente as referências marcadas e mostra o histórico persistido', async () => {
  const { envios } = instalar();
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
  expect(await screen.findByText('Enviado ao TARS (Item #201), aguardando resposta')).toBeInTheDocument();
});

it('resposta recebida: a leitura periódica traz a resposta do TARS para a conversa', async () => {
  const { sincronizacoes, estado } = instalar();
  await enviarMensagem();
  expect(await screen.findByText(/aguardando resposta/)).toBeInTheDocument();
  expect(screen.queryByText('Reduza o zoom para 60%.')).toBeNull();
  estado.responder = true;
  expect(await screen.findByText('Reduza o zoom para 60%.', {}, { timeout: 7000 })).toBeInTheDocument();
  expect(screen.getByText('TARS', { selector: 'strong' })).toBeInTheDocument();
  expect(screen.getByText('Respondido pelo TARS (Item #201)')).toBeInTheDocument();
  expect(sincronizacoes.length).toBeGreaterThan(0);
}, 15000);

it('falha/503 ao enviar fica visível no alerta e no histórico, sem aparecer como enviada', async () => {
  instalar({ envio: { status: 503, erro: 'O Orca não respondeu. Nada foi marcado como feito.', detalhe: 'O Orca não respondeu.' } });
  await enviarMensagem();
  expect(await screen.findByRole('alert')).toHaveTextContent('O Orca não respondeu. Nada foi marcado como feito.');
  expect(await screen.findByText('Falhou: O Orca não respondeu.')).toBeInTheDocument();
  expect(screen.queryByText(/aguardando resposta/)).toBeNull();
});

it('Standalone com preset ausente: bloqueio explícito, nada fica como enviado', async () => {
  instalar({ modo: 'standalone', envio: { status: 409, estado: 'nao_enviada', erro: 'O modelo configurado (claude/sonnet) não está verificado: o provedor ainda não foi testado. Nada foi enviado.', detalhe: 'Preset sem verificação (o provedor ainda não foi testado); nada foi enviado.' } });
  await enviarMensagem();
  expect(await screen.findByRole('alert')).toHaveTextContent('não está verificado');
  expect(await screen.findByText(/Não enviado: Preset sem verificação/)).toBeInTheDocument();
  expect(screen.queryByText(/aguardando resposta/)).toBeNull();
});

it('Standalone: a resposta da CLI direta aparece rotulada como tal', async () => {
  const { estado } = instalar({ modo: 'standalone' });
  await enviarMensagem();
  expect(await screen.findByText('Enviado à CLI direta, aguardando resposta')).toBeInTheDocument();
  estado.responder = true;
  expect(await screen.findByText('Reduza o zoom para 60%.', {}, { timeout: 7000 })).toBeInTheDocument();
  expect(screen.getByText('CLI direta', { selector: 'strong' })).toBeInTheDocument();
}, 15000);

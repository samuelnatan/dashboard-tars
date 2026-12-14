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

interface Cenario {
  mobile?: boolean; modo?: 'orca' | 'standalone';
  /** Resposta do servidor ao pedir aprovação (a mensagem fica no estado indicado). */
  aprovacao?: { status: number; erro: string; estado?: string; detalhe?: string };
  /** O servidor recusa tudo (identidade ausente). */
  semIdentidade?: boolean;
}

function instalar(c: Cenario = {}) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: Boolean(c.mobile) && q.includes('max-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  const modo = c.modo ?? 'orca';
  const rascunhos: Record<string, unknown>[] = [];
  const aprovacoes: Record<string, unknown>[] = [];
  const sincronizacoes: string[] = [];
  const mensagens: Record<string, unknown>[] = [];
  const estado = { responder: false };
  const negado = () => Response.json({ erro: 'O chat exige a identidade autenticada de um aprovador; sem ela fica fechado.', codigo: 'IDENTIDADE_NAO_AUTENTICADA' }, { status: 403 });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const metodo = init?.method ?? 'GET';
    if (c.semIdentidade) return negado();
    const conversa = () => ({ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length, mensagensLista: mensagens, referenciasAtuais: [] });
    if (url === '/api/morph/chat/estado') return Response.json({ modo, respostaDisponivel: true, limite: modo === 'orca' ? 'O pedido vai ao Item do vídeo no TARS.' : 'Standalone: CLI direta.' });
    if (url === '/api/morph/chat/conversas' && metodo === 'GET') return Response.json({ conversas: [{ id: 'c1', titulo: 'Conversa', criadaEm: '', atualizadaEm: '', mensagens: mensagens.length }] });
    if (url === '/api/morph/chat/conversas/c1' && metodo === 'GET') return Response.json(conversa());
    if (url === '/api/morph/chat/conversas/c1/sincronizar' && metodo === 'POST') {
      sincronizacoes.push(url);
      const m = mensagens[0];
      if (estado.responder && m && m.estado === 'enviada') {
        m.estado = 'respondida';
        m.respostas = [{ id: 'r1', origem: modo === 'orca' ? 'tars' : 'standalone', texto: 'Reduza o zoom para 60%.', recebidaEm: '' }];
      }
      return Response.json(conversa());
    }
    if (url === '/api/morph/chat/conversas/c1/mensagens' && metodo === 'POST') {
      const corpo = JSON.parse(String(init?.body)); rascunhos.push(corpo);
      mensagens.push({ id: 'm1', conversaId: 'c1', texto: corpo.texto, modo, estado: 'aguardando_aprovacao', referencias: corpo.referencias, item: null, modelo: null, detalhe: null, execucaoId: null, respostas: [], hash: 'hash-m1', solicitadoPor: 'aprovador-a', aprovadoPor: null, criadaEm: '' });
      return Response.json(mensagens.at(-1), { status: 201 });
    }
    if (url === '/api/morph/chat/conversas/c1/mensagens/m1/aprovacao' && metodo === 'POST') {
      aprovacoes.push(JSON.parse(String(init?.body)));
      const m = mensagens[0]!;
      if (c.aprovacao) { m.estado = c.aprovacao.estado ?? 'aguardando_aprovacao'; m.detalhe = c.aprovacao.detalhe ?? null; return Response.json({ erro: c.aprovacao.erro }, { status: c.aprovacao.status }); }
      m.estado = 'enviada'; m.item = modo === 'orca' ? 201 : null;
      return Response.json(m, { status: 202 });
    }
    return Response.json({ erro: 'rota' }, { status: 404 });
  }));
  return { rascunhos, aprovacoes, sincronizacoes, estado };
}

async function prepararRascunho(texto = 'Reduza o movimento') {
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  await waitFor(() => expect(document.querySelector('.chat-tars__modo')).not.toBeNull());
  fireEvent.click(screen.getByLabelText('Vídeo: ep-001'));
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: texto } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /preparar envio/i })); });
  await screen.findByRole('button', { name: /aprovar e enviar/i });
}
const aprovar = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /aprovar e enviar|aprovar de novo/i })); }); };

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

it('o envio é em dois passos: o rascunho leva só as marcadas e sem "confirmado"; só o clique de aprovação pede o envio', async () => {
  const { rascunhos, aprovacoes } = instalar();
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  await waitFor(() => expect(document.querySelector('.chat-tars__modo')).not.toBeNull());
  const caixas = screen.getAllByRole('checkbox');
  expect(caixas).toHaveLength(4);
  expect(caixas.every(c => !(c as HTMLInputElement).checked)).toBe(true); // nada vai por padrão
  fireEvent.click(screen.getByLabelText('Vídeo: ep-001'));
  fireEvent.click(screen.getByLabelText('Cena: 2'));
  expect(screen.getByText('Referências enviadas (2)')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'Reduza o movimento' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /preparar envio/i })); });
  await waitFor(() => expect(rascunhos).toHaveLength(1));
  expect(Object.keys(rascunhos[0]!).sort()).toEqual(['operationId', 'referencias', 'texto']);
  expect(rascunhos[0]!.referencias).toEqual([{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2' }]);
  expect(JSON.stringify(rascunhos[0])).not.toMatch(/canal-a|nao-marcado|confirmado/);
  expect(await screen.findByText(/Rascunho: nada foi enviado/)).toBeInTheDocument();
  expect(aprovacoes).toHaveLength(0);
  await aprovar();
  await waitFor(() => expect(aprovacoes).toHaveLength(1));
  expect(aprovacoes[0]).toEqual({ hash: 'hash-m1', confirmado: true });
  expect(await screen.findByText('Enviado ao TARS (Item #201), aguardando resposta')).toBeInTheDocument();
});

it('retry concorrente: clicar duas vezes em aprovar pede o envio uma única vez', async () => {
  const { aprovacoes } = instalar();
  await prepararRascunho();
  const botao = screen.getByRole('button', { name: /aprovar e enviar/i });
  await act(async () => { fireEvent.click(botao); fireEvent.click(botao); });
  await waitFor(() => expect(aprovacoes.length).toBeGreaterThan(0));
  expect(aprovacoes).toHaveLength(1);
});

it('identidade ausente: o chat mostra o bloqueio do servidor e nada é enviado', async () => {
  const { aprovacoes } = instalar({ semIdentidade: true });
  render(<ChatTars />);
  fireEvent.click(screen.getByRole('button', { name: /chat tars/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent('identidade autenticada');
  expect(aprovacoes).toHaveLength(0);
});

it('aprovação ausente/negada pelo servidor (403): continua rascunho, nada aparece como enviado', async () => {
  instalar({ aprovacao: { status: 403, erro: 'Esta identidade não está entre os aprovadores configurados.' } });
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByRole('alert')).toHaveTextContent('não está entre os aprovadores');
  expect(screen.getByText(/Rascunho: nada foi enviado/)).toBeInTheDocument();
  expect(screen.queryByText(/aguardando resposta/)).toBeNull();
});

it('resposta recebida: a leitura periódica traz a resposta do TARS para a conversa', async () => {
  const { sincronizacoes, estado } = instalar();
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByText(/aguardando resposta/)).toBeInTheDocument();
  expect(screen.queryByText('Reduza o zoom para 60%.')).toBeNull();
  estado.responder = true;
  expect(await screen.findByText('Reduza o zoom para 60%.', {}, { timeout: 7000 })).toBeInTheDocument();
  expect(screen.getByText('TARS', { selector: 'strong' })).toBeInTheDocument();
  expect(screen.getByText('Respondido pelo TARS (Item #201)')).toBeInTheDocument();
  expect(sincronizacoes.length).toBeGreaterThan(0);
}, 15000);

it('falha/503 ao aprovar fica visível no alerta e no histórico, sem aparecer como enviada', async () => {
  instalar({ aprovacao: { status: 503, estado: 'falhou', erro: 'O Orca não respondeu. Nada foi marcado como feito.', detalhe: 'O Orca não respondeu.' } });
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByRole('alert')).toHaveTextContent('O Orca não respondeu. Nada foi marcado como feito.');
  expect(await screen.findByText('Falhou: O Orca não respondeu.')).toBeInTheDocument();
  expect(screen.queryByText(/aguardando resposta/)).toBeNull();
  expect(screen.queryByRole('button', { name: /aprovar/i })).toBeNull(); // falhou: sem reenvio automático
});

it('Standalone com preset ausente: bloqueio explícito e a aprovação pode ser refeita depois de corrigir', async () => {
  instalar({ modo: 'standalone', aprovacao: { status: 409, estado: 'nao_enviada', erro: 'O modelo configurado (claude/sonnet) não está verificado: o provedor ainda não foi testado. Nada foi enviado.', detalhe: 'O modelo configurado não está verificado.' } });
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByRole('alert')).toHaveTextContent('não está verificado');
  expect(await screen.findByText(/Não enviado: O modelo configurado não está verificado/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Aprovar de novo' })).toBeInTheDocument();
});

it('Standalone com provedor incompatível: a rejeição do executor aparece e nada fica como enviado', async () => {
  instalar({ modo: 'standalone', aprovacao: { status: 503, estado: 'nao_enviada', erro: 'A CLI do provedor autorizado (claude) não está pronta; nenhuma outra CLI será usada no lugar. Nada foi executado.', detalhe: 'A CLI do provedor autorizado (claude) não está pronta.' } });
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByRole('alert')).toHaveTextContent('nenhuma outra CLI será usada no lugar');
  expect(screen.queryByText(/aguardando resposta/)).toBeNull();
});

it('Standalone: a resposta da CLI direta aparece rotulada como tal', async () => {
  const { estado } = instalar({ modo: 'standalone' });
  await prepararRascunho();
  await aprovar();
  expect(await screen.findByText('Enviado à CLI direta, aguardando resposta')).toBeInTheDocument();
  estado.responder = true;
  expect(await screen.findByText('Reduza o zoom para 60%.', {}, { timeout: 7000 })).toBeInTheDocument();
  expect(screen.getByText('CLI direta', { selector: 'strong' })).toBeInTheDocument();
}, 15000);

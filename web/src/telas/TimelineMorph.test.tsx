import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { LinhaMorphDocumento } from '../../../shared/morph';
import { TimelineMorph } from './TimelineMorph';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fixture(editavel = true) {
  return {
    formato: 1, qps: 30, versao: 1, editado: true, editavel, aberta: 's1',
    acervo: { cena_a: { tipo: 'video', caminho: 'cena-a.mp4', quadros: 120 }, cena_b: { tipo: 'video', caminho: 'cena-b.mp4', quadros: 120 }, voz: { tipo: 'audio', caminho: 'voz.wav', quadros: 240 } },
    sequencias: [{ id: 's1', nome: 'Principal', trilhas: [{ id: 't_v1', tipo: 'video', nome: 'Cenas', trancada: false }, { id: 't_a1', tipo: 'audio', nome: 'Voz', trancada: false }], clipes: [
      { id: 'c_cena000', trilha: 't_v1', inicio: 0, dur: 90, nome: 'Cena A', tipo: 'video', midia: 'cena_a', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 0, bloco: 1 }, estado: 'pronto' },
      { id: 'c_cena001', trilha: 't_v1', inicio: 90, dur: 90, nome: 'Cena B', tipo: 'video', midia: 'cena_b', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 1, bloco: 2 }, estado: 'pronto' },
      { id: 'c_voz1', trilha: 't_a1', inicio: 0, dur: 180, nome: 'Voz · bloco 1', tipo: 'audio', midia: 'voz', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { bloco: 1 }, estado: 'pronto' },
    ] }],
  } as LinhaMorphDocumento['documento'];
}

function instalarFetch(opcoes: { editavel?: boolean } = {}) {
  let doc = fixture(opcoes.editavel);
  let documentoDesfeito: LinhaMorphDocumento['documento'] | null = null;
  let documentoRefeito: LinhaMorphDocumento['documento'] | null = null;
  let invalidacao: Record<string, unknown> | null = null;
  let vistoEm: string | null = null;
  let falharEdicao = false;
  const chamadas: { url: string; corpo?: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const metodo = init?.method ?? 'GET';
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'canal-a', nome: 'Canal A' }] });
    if (url.endsWith('/episodios')) return Response.json({ episodios: [{ episodio: 'ep-001', titulo: 'Episódio 1', motor: { projeto: 'proj-1', caminho: null } }] });
    if (url.endsWith('/desfazer')) {
      chamadas.push({ url }); doc = documentoDesfeito!;
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: false, pode_refazer: true, avisos: [], invalidacao });
    }
    if (url.endsWith('/refazer')) {
      chamadas.push({ url }); doc = documentoRefeito!;
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: true, pode_refazer: false, avisos: [], invalidacao });
    }
    if (url.endsWith('/invalidacao-vista')) {
      vistoEm = '2026-12-13T20:00:00.000Z';
      if (invalidacao) invalidacao = { ...invalidacao, vistoEm };
      return Response.json({ invalidacao });
    }
    if (url.endsWith('/contexto-tars')) {
      const corpo = JSON.parse(String(init?.body)) as Record<string, unknown>; chamadas.push({ url, corpo });
      return Response.json({ estado: 'enviado_ao_tars', item: 146, mensagem: 'msg-146' }, { status: 202 });
    }
    if (url.endsWith('/op')) {
      const corpo = JSON.parse(String(init?.body)) as Record<string, unknown>; chamadas.push({ url, corpo });
      const args = corpo.args as Record<string, unknown>, seq = doc.sequencias[0]!;
      if (corpo.op === 'editar' && falharEdicao) {
        falharEdicao = false;
        return Response.json({ erro: 'Trilha bloqueada; edição recusada.' }, { status: 409 });
      }
      documentoDesfeito = structuredClone(doc);
      if (corpo.op === 'mover') seq.clipes.find(c => c.id === (args.clipes as string[])[0])!.inicio = args.inicio as number;
      if (corpo.op === 'editar') {
        const clip = seq.clipes.find(c => c.id === args.clipe)!;
        for (const key of ['nome', 'volume', 'velocidade', 'fade_in', 'fade_out', 'midia']) if (key in args) (clip as unknown as Record<string, unknown>)[key] = args[key];
      }
      if (corpo.op === 'aparar') {
        const clip = seq.clipes.find(c => c.id === args.clipe)!;
        clip.dur = Number(args.quadro) - clip.inicio;
      }
      if (corpo.op === 'dividir') {
        const c = seq.clipes.find(v => v.id === args.clipe)!;
        const quadro = args.quadro as number;
        const original = c.dur; const inicio = c.inicio; const novo = structuredClone(c);
        novo.id = `${c.id}_corte`; novo.inicio = quadro; novo.dur = inicio + original - quadro; c.dur = quadro - inicio; seq.clipes.push(novo);
        documentoRefeito = structuredClone(doc);
      }
      doc = { ...doc, versao: doc.versao + 1 };
      invalidacao = { versao: doc.versao, escopo: 'documento', dependencias: corpo.op === 'editar' && Object.keys(args).every(k => ['clipe', 'nome'].includes(k)) ? [] : ['montagem'], estado: corpo.op === 'editar' && Object.keys(args).every(k => ['clipe', 'nome'].includes(k)) ? 'nao_afetado' : 'pendente', vistoEm, atualizadoEm: '2026-12-13T20:00:00.000Z' };
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: true, pode_refazer: false, avisos: [], invalidacao, projecoes: ['storyboard', 'blocos', 'timeline'] });
    }
    if (url.includes('/timeline/')) {
      chamadas.push({ url });
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: Boolean(documentoDesfeito), pode_refazer: Boolean(documentoRefeito), avisos: [], invalidacao, itemTars: 146, regeneracao: { cenas: [0, 1], blocosProntos: [1, 2], desdeBloco: ['voz', 'so_voz'] } });
    }
    throw new Error(`fetch inesperado: ${metodo} ${url}`);
  }));
  return { chamadas, get doc() { return doc; }, falharProximaEdicao: () => { falharEdicao = true; }, get visto() { return vistoEm; } };
}

it('projeta o documento único, persiste edições, envia contexto selecionado e recupera recusas', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const api = instalarFetch();
  render(<TimelineMorph />);
  await screen.findByRole('tab', { name: 'Timeline' });
  expect(await screen.findByRole('button', { name: /Cena A/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Storyboard' }));
  expect(screen.getAllByText('Cena A').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('tab', { name: 'Blocos' }));
  expect(screen.getByRole('heading', { name: 'Bloco 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Bloco 2' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  fireEvent.click(screen.getByRole('button', { name: /Cena B/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Mover +' }));
  await waitFor(() => expect(api.chamadas.some(c => c.corpo?.op === 'mover')).toBe(true));
  expect((api.chamadas.find(c => c.corpo?.op === 'mover')?.corpo?.args as Record<string, unknown>).inicio).toBe(120);
  fireEvent.click(screen.getByRole('tab', { name: 'Storyboard' }));
  expect(await screen.findByText('4.00 s · 3.00 s')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  const volume = screen.getByLabelText('Volume');
  fireEvent.change(volume, { target: { value: '0.5' } });
  expect(api.doc.sequencias[0]!.clipes.find(c => c.id === 'c_cena001')?.volume).toBe(1);
  fireEvent.blur(volume);
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes.find(c => c.id === 'c_cena001')?.volume).toBe(0.5));
  expect(screen.getByLabelText('Volume')).toHaveValue(0.5);
  expect(await screen.findByText(/Dependências pendentes/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como visto' }));
  await waitFor(() => expect(api.visto).not.toBeNull());

  const fade = screen.getByLabelText('Fade de entrada (quadros)');
  fireEvent.change(fade, { target: { value: '5' } }); fireEvent.blur(fade);
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes.find(c => c.id === 'c_cena001')?.fade_in).toBe(5));
  const duracao = screen.getByLabelText('Duração (quadros)');
  fireEvent.change(duracao, { target: { value: '80' } }); fireEvent.blur(duracao);
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes.find(c => c.id === 'c_cena001')?.dur).toBe(80));

  api.falharProximaEdicao();
  const velocidade = screen.getByLabelText('Velocidade');
  fireEvent.change(velocidade, { target: { value: '1.5' } }); fireEvent.blur(velocidade);
  expect(await screen.findByRole('alert')).toHaveTextContent('Trilha bloqueada; edição recusada.');
  await waitFor(() => expect(screen.getByLabelText('Velocidade')).toHaveValue(1));
  fireEvent.click(screen.getByRole('button', { name: 'Recarregar documento' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());

  const pergunta = screen.getByLabelText('Pedir mudança contextual ao TARS');
  fireEvent.change(pergunta, { target: { value: 'Reduza o movimento' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar ao TARS' }));
  await waitFor(() => expect(api.chamadas.some(c => c.url.endsWith('/contexto-tars'))).toBe(true));
  const contexto = api.chamadas.find(c => c.url.endsWith('/contexto-tars'))?.corpo;
  expect(contexto).toMatchObject({ clipe: 'c_cena001', pergunta: 'Reduza o movimento', confirmado: true });
  expect(await screen.findByText('Pedido enviado ao TARS no Item #146.')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  fireEvent.click(screen.getByRole('button', { name: /Cena A/ }));
  fireEvent.change(screen.getByLabelText('Cortar no quadro'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cortar clipe' }));
  await waitFor(() => expect(api.chamadas.some(c => c.corpo?.op === 'dividir' && (c.corpo.args as Record<string, unknown>).quadro === 3)).toBe(true));
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes).toHaveLength(4));
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  await waitFor(() => expect(api.chamadas.some(c => c.url.endsWith('/desfazer'))).toBe(true));
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes).toHaveLength(3));
  fireEvent.click(screen.getByRole('button', { name: 'Refazer' }));
  await waitFor(() => expect(api.chamadas.some(c => c.url.endsWith('/refazer'))).toBe(true));
  await waitFor(() => expect(api.doc.sequencias[0]!.clipes).toHaveLength(4));
  fireEvent.click(screen.getByRole('tab', { name: 'Blocos' }));
  expect(within(screen.getByRole('heading', { name: 'Bloco 1' }).closest('article')!).getAllByRole('button').length).toBeGreaterThan(2);
});

it('desabilita todos os controles de edição quando o documento é somente leitura', async () => {
  instalarFetch({ editavel: false });
  render(<TimelineMorph />);
  await screen.findByRole('tab', { name: 'Timeline' });
  expect(screen.getByLabelText('Volume')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Mover +' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeDisabled();
});

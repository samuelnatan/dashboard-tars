import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { LinhaMorphDocumento } from '../../../shared/morph';
import { TimelineMorph } from './TimelineMorph';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fixture() {
  return {
    formato: 1, qps: 30, versao: 1, editado: true, editavel: true, aberta: 's1',
    acervo: { cena_a: { tipo: 'video', caminho: 'cena-a.mp4', quadros: 120 }, cena_b: { tipo: 'video', caminho: 'cena-b.mp4', quadros: 120 }, voz: { tipo: 'audio', caminho: 'voz.wav', quadros: 240 } },
    sequencias: [{ id: 's1', nome: 'Principal', trilhas: [{ id: 't_v1', tipo: 'video', nome: 'Cenas', trancada: false }, { id: 't_a1', tipo: 'audio', nome: 'Voz', trancada: false }], clipes: [
      { id: 'c_cena000', trilha: 't_v1', inicio: 0, dur: 90, nome: 'Cena A', tipo: 'video', midia: 'cena_a', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 0, bloco: 1 }, estado: 'pronto' },
      { id: 'c_cena001', trilha: 't_v1', inicio: 90, dur: 90, nome: 'Cena B', tipo: 'video', midia: 'cena_b', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 1, bloco: 2 }, estado: 'pronto' },
      { id: 'c_voz1', trilha: 't_a1', inicio: 0, dur: 180, nome: 'Voz · bloco 1', tipo: 'audio', midia: 'voz', volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { bloco: 1 }, estado: 'pronto' },
    ] }],
  } as LinhaMorphDocumento['documento'];
}

it('projeta o mesmo documento em storyboard, blocos e timeline e atualiza as três vistas após edição', async () => {
  let doc = fixture();
  let documentoDesfeito: LinhaMorphDocumento['documento'] | null = null;
  let documentoRefeito: LinhaMorphDocumento['documento'] | null = null;
  const chamadas: { url: string; corpo?: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const metodo = init?.method ?? 'GET';
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'canal-a', nome: 'Canal A' }] });
    if (url.endsWith('/episodios')) return Response.json({ episodios: [{ episodio: 'ep-001', titulo: 'Episódio 1', motor: { projeto: 'proj-1', caminho: null } }] });
    if (url.endsWith('/desfazer')) {
      chamadas.push({ url }); doc = documentoDesfeito!;
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: false, pode_refazer: true, avisos: [] });
    }
    if (url.endsWith('/refazer')) {
      chamadas.push({ url }); doc = documentoRefeito!;
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: true, pode_refazer: false, avisos: [] });
    }
    if (url.endsWith('/op')) {
      const corpo = JSON.parse(String(init?.body)) as Record<string, unknown>; chamadas.push({ url, corpo });
      const args = corpo.args as Record<string, unknown>, seq = doc.sequencias[0]!;
      if (corpo.op === 'mover') seq.clipes.find(c => c.id === (args.clipes as string[])[0])!.inicio = args.inicio as number;
      if (corpo.op === 'dividir') {
        documentoDesfeito = structuredClone(doc);
        const c = seq.clipes.find(v => v.id === args.clipe)!;
        const quadro = args.quadro as number;
        const original = c.dur; const novo = structuredClone(c); novo.id = `${c.id}_corte`; novo.inicio = quadro; novo.dur = original - quadro; c.dur = quadro - c.inicio; seq.clipes.push(novo);
        documentoRefeito = structuredClone(doc);
      }
      doc = { ...doc, versao: doc.versao + 1 };
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: true, pode_refazer: false, avisos: [], invalidacao: { projecoes: ['storyboard', 'blocos', 'timeline'] } });
    }
    if (url.includes('/timeline/')) {
      chamadas.push({ url });
      return Response.json({ documento: doc, duracao: 180, pode_desfazer: false, pode_refazer: false, avisos: [] });
    }
    throw new Error(`fetch inesperado: ${metodo} ${url}`);
  }));

  render(<TimelineMorph />);
  await screen.findByRole('tab', { name: 'Timeline' });
  expect(await screen.findByRole('button', { name: /Cena A/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Storyboard' }));
  expect(screen.getAllByText('Cena A').length).toBeGreaterThan(0);
  expect(screen.getByText('0.00 s · 3.00 s')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Blocos' }));
  expect(screen.getByRole('heading', { name: 'Bloco 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Bloco 2' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  fireEvent.click(screen.getByRole('button', { name: /Cena B/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Mover +' }));
  await waitFor(() => expect(chamadas.some(c => c.corpo?.op === 'mover')).toBe(true));
  expect((chamadas.find(c => c.corpo?.op === 'mover')?.corpo?.args as Record<string, unknown>).inicio).toBe(120);
  fireEvent.click(screen.getByRole('tab', { name: 'Storyboard' }));
  expect(await screen.findByText('4.00 s · 3.00 s')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  fireEvent.click(screen.getByRole('button', { name: /Cena A/ }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Cortar no quadro' }), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cortar clipe' }));
  await waitFor(() => expect(chamadas.some(c => c.corpo?.op === 'dividir' && (c.corpo.args as Record<string, unknown>).quadro === 3)).toBe(true));
  await waitFor(() => expect(doc.sequencias[0]!.clipes).toHaveLength(4));
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  await waitFor(() => expect(chamadas.some(c => c.url.endsWith('/desfazer'))).toBe(true));
  await waitFor(() => expect(doc.sequencias[0]!.clipes).toHaveLength(3));
  fireEvent.click(screen.getByRole('button', { name: 'Refazer' }));
  await waitFor(() => expect(chamadas.some(c => c.url.endsWith('/refazer'))).toBe(true));
  await waitFor(() => expect(doc.sequencias[0]!.clipes).toHaveLength(4));
  fireEvent.click(screen.getByRole('tab', { name: 'Blocos' }));
  expect(within(screen.getByRole('heading', { name: 'Bloco 1' }).closest('article')!).getAllByRole('button').length).toBeGreaterThan(2);
});

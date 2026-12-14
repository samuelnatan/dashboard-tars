import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudioProducao } from './StudioProducao';

afterEach(() => vi.unstubAllGlobals());

it('opens an existing episode, starts or resumes through the API, and renders persisted DNA and steps', async () => {
  const calls: { url: string; method: string; headers?: Headers }[] = [];
  let started = false;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); const method = init?.method ?? 'GET'; calls.push({ url, method, headers: new Headers(init?.headers) });
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'jardim-vertical-em-casa', nome: 'Jardim Vertical em Casa', pasta: '04-jardim-vertical-em-casa' }] });
    if (url.endsWith('/episodios')) return Response.json({ episodios: [{ episodio: 'jvc-validacao-a1', titulo: 'Validação isolada do estúdio', schema: 'morph-episodio-v2', pasta: 'episodios/validacao-a1' }] });
    if (url.endsWith('/dna')) return Response.json({ origem: 'morph', somenteLeitura: false, versao: 1, hash: 'a'.repeat(64), secoes: { identidade_editorial: { texto: 'Didática e acolhedora' } } });
    if (url.includes('/dna/etapas/roteiro/compilar')) return Response.json({ dnaVersao: 1, dnaHash: 'a'.repeat(64), campos: [{ caminho: 'identidade_editorial.texto' }], prompt: 'Tom claro.' });
    if (url.endsWith('/iniciar')) { started = true; return Response.json({ videoId: 'jvc-validacao-a1', formato: '16:9' }, { status: 201 }); }
    if (url.includes('/videos/jvc-validacao-a1')) return started ? Response.json({ videoId: 'jvc-validacao-a1', canal: 'jardim-vertical-em-casa', formato: '16:9', proximo: 'briefing', sugestao: 'Próximo passo: Briefing e estratégia.', passos: [{ id: 'briefing', nome: 'Briefing e estratégia', situacao: 'pendente', portao: false, bloqueio: null }] }) : Response.json({ erro: 'produção ainda não iniciada' }, { status: 404 });
    return Response.json({ erro: 'não encontrado' }, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<StudioProducao />);

  await screen.findByRole('option', { name: /Validação isolada/ });
  await userEvent.selectOptions(await screen.findByLabelText('Episódio existente'), 'jvc-validacao-a1');
  expect(await screen.findByRole('heading', { name: 'Validação isolada do estúdio' })).toBeInTheDocument();
  expect(await screen.findByText(/Compilado para roteiro · 1 campo/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Iniciar produção' }));
  expect(await screen.findByRole('region', { name: 'Estado persistido da produção' })).toBeInTheDocument();
  expect(screen.getByText(/briefing/)).toBeInTheDocument();
  expect(screen.getByText(/v1 · aaaaaaaaaaaa/)).toBeInTheDocument();
  await waitFor(() => expect(calls.some(c => c.url.endsWith('/iniciar') && c.method === 'POST' && c.headers?.get('x-painel') === '1')).toBe(true));
});

it('keeps legacy DNA visible and reports the API refusal without hiding the channel', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'jardim', nome: 'Jardim', pasta: '04-jardim' }] });
    if (url.endsWith('/episodios')) return Response.json({ episodios: [{ episodio: 'ep1', titulo: 'Piloto', schema: 'legado-v1', pasta: 'episodios/ep1' }] });
    if (url.endsWith('/dna')) return Response.json({ origem: 'legado', somenteLeitura: true, versao: 0, hash: null, secoes: {} });
    if (url.includes('/dna/etapas/roteiro/compilar')) return Response.json({ dnaVersao: 0, dnaHash: 'b'.repeat(64), campos: [{ caminho: 'editorial.promise' }], prompt: 'Promessa do DNA legado.' });
    if (url.includes('/videos/ep1/iniciar')) return Response.json({ erro: 'Canal legado: esteira somente leitura até a migração (OCE-76).' }, { status: 409 });
    if (url.includes('/videos/ep1')) return Response.json({ erro: 'Produção não iniciada.' }, { status: 404 });
    return Response.json({ erro: 'não encontrado' }, { status: 404 });
  }));
  render(<StudioProducao />);
  await screen.findByRole('option', { name: /Piloto/ });
  await userEvent.selectOptions(await screen.findByLabelText('Episódio existente'), 'ep1');
  expect(await screen.findByText(/Legado · somente leitura/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Iniciar produção' }));
  expect(await screen.findByText(/Canal legado/)).toBeInTheDocument();
});

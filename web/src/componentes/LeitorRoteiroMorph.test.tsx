import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LeitorRoteiroMorph } from './LeitorRoteiroMorph';

const roteiro = [
  '# Rega sem molhar', '',
  '## B0 Gancho', '', 'Você já regou a planta certinho e ela amarelou do mesmo jeito?', '',
  '## B1 O teste do dedo', '', 'Enfie o dedo na terra até a segunda junta. Se estiver seca, regue.', '',
  '## CTA1 Fecho', '', 'O guia completo está na descrição.',
].join('\n');
const estrutura = '## B0\nImagem: close da folha amarela.\n';
const base = '/api/morph/roteiros/canal-fixture/ep-001';
const sha = 'a'.repeat(64);

beforeEach(() => {
  localStorage.clear();
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function simularApi(estruturaDisponivel = true) {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    chamadas.push(url);
    if (url === base) {
      return Response.json({
        canal: 'canal-fixture', episodio: 'ep-001', titulo: 'Rega sem molhar',
        narrado: { caminho: 'episodios/ep-001/roteiro/ROTEIRO-NARRADO.md', sha256: sha, bytes: roteiro.length, modificadoEm: '2026-12-12T12:00:00Z' },
        estrutura: estruturaDisponivel ? { caminho: 'episodios/ep-001/roteiro/ESTRUTURA-NARRATIVA.md', sha256: 'b'.repeat(64), bytes: 10, modificadoEm: '2026-12-12T12:00:00Z' } : null,
        api: { narrado: `${base}/narrado`, estrutura: estruturaDisponivel ? `${base}/estrutura` : null },
      });
    }
    if (url === `${base}/narrado`) return new Response(roteiro);
    if (url === `${base}/estrutura`) return new Response(estrutura);
    return new Response('', { status: 404 });
  }));
  return chamadas;
}

it('abre o roteiro narrado do MORPH no Document Reader existente, com os modos Focus, Overview e Listen', async () => {
  const chamadas = simularApi();
  const usuario = userEvent.setup();
  render(<LeitorRoteiroMorph canal="canal-fixture" episodio="ep-001" fechar={() => {}} />);

  expect(await screen.findByRole('dialog', { name: 'Leitor de documentos' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Rega sem molhar' })).toBeInTheDocument();
  expect(chamadas).toContain(`${base}/narrado`);
  expect(chamadas).toContain(`${base}/estrutura`);
  expect(chamadas.some(c => c.startsWith('/api/revisoes/')), 'não usa o endpoint do Review Center legado').toBe(false);

  const modos = await screen.findByRole('navigation', { name: 'Modo de leitura' });
  expect(within(modos).getAllByRole('button').map(b => b.textContent)).toEqual(['Normal', 'Focus', 'Overview', 'Listen']);

  await usuario.click(within(modos).getByRole('button', { name: 'Focus' }));
  const bloco = await screen.findByText(/O guia completo está na descrição/);
  expect(bloco).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: /Anterior/ }));
  expect(await screen.findByText(/Enfie o dedo na terra/)).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Progresso de leitura' })).toHaveAttribute('max', '3');
  expect(screen.getByText('Roteiro narrado')).toBeInTheDocument();

  await usuario.click(within(modos).getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('button', { name: 'Ler CTA1 Fecho em Focus' })).toBeInTheDocument();

  await usuario.click(within(modos).getByRole('button', { name: 'Listen' }));
  expect(within(modos).getByRole('button', { name: 'Listen' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('link', { name: 'Baixar original' })).toHaveAttribute('href', `${base}/narrado`);
});

it('sem roteiro narrado, avisa em vez de abrir um leitor vazio', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ erro: 'sem roteiro' }), { status: 404 })));
  render(<LeitorRoteiroMorph canal="canal-fixture" episodio="ep-009" fechar={() => {}} />);
  expect(await screen.findByText('Este episódio ainda não tem roteiro narrado.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

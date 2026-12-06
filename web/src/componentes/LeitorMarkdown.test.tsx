import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ArtefatoRevisao, RevisaoVideo } from '../dados/contrato';
import { LeitorMarkdown } from './LeitorMarkdown';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('renderiza GFM e bloqueia HTML bruto, links executáveis e imagens remotas', async () => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response([
    '# Roteiro fixture', '', '**Texto forte**', '', '| Tempo |', '| --- |', '| 30 s |', '',
    '[Link inseguro](javascript:alert%281%29)', '', '<img src="/fora">', '',
    '![Remota](https://example.invalid/pixel.png)', '', '![Imagem local](captura.png)',
  ].join('\n'))));
  const revisao = {
    id: 'review-fixture', canal_id: 'canal-fixture', video_id: 'fixture-ep003', criada_em: '2026-12-05T10:00:00Z',
    estado: 'aguardando_revisao',
  } as RevisaoVideo;
  const artefato = { id: 'roteiro', caminho: 'DOCS/roteiro.md', papel: 'roteiro', versao: 'v001' } as ArtefatoRevisao;
  const { container } = render(<LeitorMarkdown revisao={revisao} artefato={artefato} fechar={() => {}} />);
  expect(await screen.findByRole('heading', { name: 'Roteiro fixture' })).toBeInTheDocument();
  expect(screen.getByRole('table')).toHaveTextContent('30 s');
  expect(screen.queryByRole('link', { name: 'Link inseguro' })).toBeNull();
  expect(container.querySelectorAll('img')).toHaveLength(1);
  expect(screen.getByRole('img', { name: 'Imagem local' })).toHaveAttribute('src',
    '/api/revisoes/review-fixture/artefatos/roteiro/referencia?path=captura.png');
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ArtefatoRevisao, ComentarioRevisao, RevisaoVideo } from '../dados/contrato';
import { FeedbackRevisao } from './FeedbackRevisao';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sugere Aprovar e só envia uma decisão após confirmação explícita', async () => {
  const acoes: object[] = [];
  const comentarios: ComentarioRevisao[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, opcoes?: RequestInit) => {
    if (opcoes?.method === 'POST') {
      const acao = JSON.parse(String(opcoes.body));
      acoes.push(acao);
      if (acao.acao === 'comentar') comentarios.push({ id: 'c001', kind: 'geral', text: acao.texto });
    }
    return Response.json({ comentarios, decisoes: [], pode_comentar: true, pode_decidir: true, test: true });
  }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const revisao = {
    id: 'review-fixture', versao: 'v002-final', manifesto_sha256: 'a'.repeat(64), gate: 'G03',
  } as RevisaoVideo;
  render(<FeedbackRevisao revisao={revisao} artefato={{ id: 'audio' } as ArtefatoRevisao} ancora={null} />);

  const campo = await screen.findByLabelText('Comentário');
  const ajustes = screen.getByRole('button', { name: 'Pedir ajustes' });
  expect(ajustes).toBeDisabled();
  fireEvent.change(campo, { target: { value: 'aprovado com ressalvas' } });
  expect(screen.queryByText(/Para formalizar/)).not.toBeInTheDocument();
  fireEvent.change(campo, { target: { value: 'Aprovado.' } });
  expect(screen.getByText(/Para formalizar/)).toBeInTheDocument();
  expect(acoes).toEqual([]);

  fireEvent.click(screen.getByRole('button', { name: 'Registrar comentário' }));
  await screen.findByText('Aprovado.');
  expect(acoes).toEqual([{ acao: 'comentar', texto: 'Aprovado.', kind: 'geral', ancora: '' }]);
  expect(ajustes).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
  expect(acoes).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(acoes).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
  expect(acoes[1]).toMatchObject({ acao: 'decidir', escolha: 'aprovado', manifesto_sha256: revisao.manifesto_sha256 });
  await screen.findByRole('button', { name: 'Aprovar' });
});

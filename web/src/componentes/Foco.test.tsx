import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderizarApp } from '../teste/renderizar';

describe('Foco (OCE-28)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 25, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const iniciarNaOce31 = async (user: ReturnType<typeof userEvent.setup>) => {
    const cartao = await screen.findByRole('article', { name: /OCE-31/ });
    await user.click(within(cartao).getByRole('button', { name: /Focar em OCE-31/ }));
    // OCE-31 está em Todo: o painel pergunta se deve mover para In Progress.
    expect(within(cartao).getByText(/Mover para In Progress/)).toBeInTheDocument();
    await user.click(within(cartao).getByRole('button', { name: 'Focar e mover' }));
  };

  it('inicia, pausa, retoma e conclui um pomodoro', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { estado } = renderizarApp();
    await iniciarNaOce31(user);

    const timer = await screen.findAllByRole('timer');
    expect(timer[0]).toHaveTextContent(/2[45]:\d\d/);
    expect(estado.tarefas.find((t) => t.id === 't-31')?.estado).toBe('In Progress');

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getAllByRole('timer')[0]).toHaveTextContent(/2[34]:\d\d/);

    const foco = screen.getByRole('region', { name: 'Foco' });
    await user.click(within(foco).getByRole('button', { name: /Pausar/ }));
    expect(await within(foco).findByText('Foco pausado')).toBeInTheDocument();
    const congelado = screen.getAllByRole('timer')[0]!.textContent;
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(screen.getAllByRole('timer')[0]).toHaveTextContent(congelado!);

    await user.click(within(foco).getByRole('button', { name: /Retomar/ }));
    await user.click(await within(foco).findByRole('button', { name: /Concluir/ }));
    expect(await within(foco).findByText('Nenhum foco agora')).toBeInTheDocument();
  });

  it('abre a pausa quando a conclusão chega pelo stream', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { estado, fonte } = renderizarApp();
    await iniciarNaOce31(user);

    await act(() => vi.advanceTimersByTimeAsync(25 * 60_000));
    await act(async () => {
      await fonte.acaoFoco('concluir', estado.foco_ativo!.id);
      await vi.advanceTimersByTimeAsync(1000);
    });

    const foco = screen.getByRole('region', { name: 'Foco' });
    expect(within(foco).getByText('Pausa curta')).toBeInTheDocument();
    expect(within(foco).getByRole('timer')).toHaveTextContent(/04:59|05:00/);
  });

  it('descarta só depois de confirmar', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarApp();
    await iniciarNaOce31(user);
    const foco = await screen.findByRole('region', { name: 'Foco' });
    await user.click(within(foco).getByRole('button', { name: /Descartar/ }));
    expect(within(foco).getByText(/O tempo não conta/)).toBeInTheDocument();
    await user.click(within(foco).getByRole('button', { name: 'Descartar' }));
    expect(await within(foco).findByText('Nenhum foco agora')).toBeInTheDocument();
  });

  it('pausa e retoma com a barra de espaço', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarApp();
    await iniciarNaOce31(user);
    const foco = await screen.findByRole('region', { name: 'Foco' });
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard(' ');
    expect(await within(foco).findByText('Foco pausado')).toBeInTheDocument();
    await user.keyboard(' ');
    expect(await within(foco).findByText('Focando em')).toBeInTheDocument();
  });

  it('soma a sessão aberta no foco do dia e da tarefa', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarApp();
    await iniciarNaOce31(user);
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(screen.getByText(/2h20 de foco hoje/)).toBeInTheDocument();
    expect(screen.getByText(/1h15 nesta tarefa/)).toBeInTheDocument();
  });

  it('recupera a sessão depois de recarregar a página', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const primeira = renderizarApp();
    await iniciarNaOce31(user);
    const sessao = primeira.estado.foco_ativo;
    expect(sessao).not.toBeNull();
    primeira.unmount();

    renderizarApp((e) => {
      e.foco_ativo = sessao;
    }, '#/foco');
    expect(await screen.findByText('Focando em')).toBeInTheDocument();
    expect(screen.getAllByRole('timer')[0]).toHaveTextContent(/2[45]:\d\d/);
  });
});

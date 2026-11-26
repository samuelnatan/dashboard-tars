import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderizarApp } from '../teste/renderizar';

describe('Kanban (OCE-27)', () => {
  it('mostra as quatro colunas com o OCE-NN e o link para o Linear', async () => {
    renderizarApp();
    for (const titulo of ['A fazer', 'Em andamento', 'Em espera', 'Feito']) {
      expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
    }
    const cartao = screen.getByRole('article', { name: /OCE-31/ });
    expect(within(cartao).getByRole('link', { name: /OCE-31/ })).toHaveAttribute('href', expect.stringContaining('OCE-31'));
    expect(within(cartao).getByText('1h05')).toBeInTheDocument();
  });

  it('mostra o selo do agent nas tarefas em que um bot trabalha', async () => {
    renderizarApp();
    const cartao = await screen.findByRole('article', { name: /OCE-13/ });
    expect(within(cartao).getByText('STUDIO')).toBeInTheDocument();
    expect(within(cartao).getByText('trabalhando')).toBeInTheDocument();
  });

  it('cria uma tarefa pessoal que aparece em A fazer', async () => {
    const user = userEvent.setup();
    renderizarApp();
    await user.click(await screen.findByRole('button', { name: /Tarefa pessoal/ }));
    await user.click(screen.getByRole('button', { name: 'Criar' }));
    expect(screen.getByText('Escreva o que precisa ser feito.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nova tarefa pessoal'), 'Pagar o contador');
    await user.click(screen.getByRole('button', { name: 'Criar' }));
    const coluna = screen.getByRole('region', { name: /A fazer/ });
    expect(await within(coluna).findByText('Pagar o contador')).toBeInTheDocument();
    expect(within(coluna).getAllByText('Pessoal').length).toBeGreaterThan(0);
  });

  it('explica a coluna vazia', async () => {
    renderizarApp((e) => {
      e.tarefas = e.tarefas.filter((t) => t.coluna_painel !== 'feito');
    });
    expect(await screen.findByText('Nada concluído nos últimos 7 dias.')).toBeInTheDocument();
  });

  it('avisa quando o Linear está fora do ar sem derrubar a Home', async () => {
    renderizarApp((e) => {
      e.saude.linear = { estado: 'erro', aviso: null };
    });
    expect(await screen.findByText(/Mostrando as tarefas da última leitura/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A fazer' })).toBeInTheDocument();
  });
});

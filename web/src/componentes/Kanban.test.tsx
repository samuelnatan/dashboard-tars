import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderizarApp } from '../teste/renderizar';

describe('Home pessoal', () => {
  it('separa tarefas pessoais da produção operacional', async () => {
    renderizarApp();
    const tarefas = await screen.findByRole('region', { name: 'Minhas tarefas' });
    expect(within(tarefas).getByRole('article', { name: /OCE-31/ })).toBeInTheDocument();
    expect(within(tarefas).getByRole('article', { name: /OCE-40/ })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: /OCE-14/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'A fazer' })).toBeNull();
  });

  it('cria uma tarefa pessoal na lista pessoal da Home', async () => {
    const user = userEvent.setup();
    renderizarApp();
    const tarefas = await screen.findByRole('region', { name: 'Minhas tarefas' });
    await user.click(within(tarefas).getByRole('button', { name: /Tarefa pessoal/ }));
    await user.click(within(tarefas).getByRole('button', { name: 'Criar' }));
    expect(within(tarefas).getByText('Escreva o que precisa ser feito.')).toBeInTheDocument();
    await user.type(within(tarefas).getByLabelText('Nova tarefa pessoal'), 'Pagar o contador');
    await user.click(within(tarefas).getByRole('button', { name: 'Criar' }));
    expect(await within(tarefas).findByText('Pagar o contador')).toBeInTheDocument();
  });
});

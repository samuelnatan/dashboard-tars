import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderizarApp } from '../teste/renderizar';

describe('Precisa de você (OCE-26)', () => {
  it('lista os itens do mais antigo para o mais novo, com ação primária', async () => {
    renderizarApp();
    const bloco = await screen.findByRole('region', { name: /Precisa de você/ });
    const itens = within(bloco).getAllByRole('listitem');
    expect(itens).toHaveLength(3);
    expect(itens[0]).toHaveTextContent('OCE-11');
    expect(within(itens[0]!).getByRole('link', { name: /Abrir no Linear/ })).toHaveAttribute('href', expect.stringContaining('OCE-11'));
    expect(itens[1]).toHaveTextContent('Responder no Orca');
    expect(itens[2]).toHaveTextContent('Worker bloqueado');
  });

  it('mostra o estado vazio quando nada espera decisão', async () => {
    renderizarApp((e) => {
      e.decisoes = [];
    });
    expect(await screen.findByText(/Nada esperando por você/)).toBeInTheDocument();
    expect(screen.getByText('nada esperando')).toBeInTheDocument();
  });

  it('mostra que o Orca não está rodando no bloco de agents', async () => {
    renderizarApp((e) => {
      e.agents = [];
      e.saude.orca = { estado: 'desligado', aviso: 'Orca não está rodando.' };
    });
    expect(await screen.findByText(/Abra o Orca para ver os agents/)).toBeInTheDocument();
  });
});

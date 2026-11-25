import { describe, expect, it } from 'vitest';
import { criarEstadoMock } from '../mocks/dados';
import { agruparPorColuna, ordenarDecisoes, tarefasFocaveis } from './agrupar';

describe('agruparPorColuna', () => {
  it('distribui as tarefas pela coluna do painel, urgentes primeiro', () => {
    const g = agruparPorColuna(criarEstadoMock().tarefas);
    expect(g.a_fazer.map((t) => t.identificador)).toEqual(['OCE-31', 'OCE-14', 'OCE-40', 'OCE-17']);
    expect(g.em_espera).toHaveLength(3);
    expect(g.feito[0]?.identificador).toBe('OCE-20');
  });

  it('ignora tarefas sem coluna', () => {
    const e = criarEstadoMock();
    e.tarefas.forEach((t) => (t.coluna_painel = null));
    const g = agruparPorColuna(e.tarefas);
    expect(Object.values(g).flat()).toHaveLength(0);
  });

  it('sugere para foco só o que não está com agent', () => {
    const ids = tarefasFocaveis(criarEstadoMock().tarefas).map((t) => t.identificador);
    expect(ids).toContain('OCE-22');
    expect(ids).not.toContain('OCE-13');
  });
});

describe('ordenarDecisoes', () => {
  it('põe o item mais antigo primeiro', () => {
    const itens = ordenarDecisoes(criarEstadoMock().decisoes);
    expect(itens.map((i) => i.id)).toEqual(['d-1', 'd-2', 'd-3']);
  });
});

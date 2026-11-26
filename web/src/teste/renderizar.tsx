import { render } from '@testing-library/react';
import type { EstadoPainel } from '../dados/contrato';
import { App } from '../App';
import { criarEstadoMock } from '../mocks/dados';
import { criarFonteMock } from '../mocks/fonte-mock';

/** Renderiza o app inteiro contra a fonte mock, com um estado ajustável. */
export function renderizarApp(ajustar?: (e: EstadoPainel) => void, rota = '#/') {
  window.location.hash = rota;
  const estado = criarEstadoMock();
  ajustar?.(estado);
  const fonte = criarFonteMock({ estado });
  return { ...render(<App fonte={fonte} />), fonte, estado };
}

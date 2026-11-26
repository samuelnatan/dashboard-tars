import { criarFonteMock } from '../mocks/fonte-mock';
import { criarFonteApi } from './api';
import type { FonteDados } from './fonte';

/**
 * Decide de onde vêm os dados. Ordem: `?dados=mock|api` na URL, depois
 * `VITE_DADOS`, depois o padrão (mock em `npm run dev`, API no build).
 */
export function escolherFonte(): FonteDados {
  const daUrl = new URLSearchParams(window.location.search).get('dados');
  const escolha = daUrl === 'mock' || daUrl === 'api' ? daUrl : (import.meta.env.VITE_DADOS ?? (import.meta.env.DEV ? 'mock' : 'api'));
  return escolha === 'mock' ? criarFonteMock({ simularACada: 20_000, latencia: 250 }) : criarFonteApi();
}

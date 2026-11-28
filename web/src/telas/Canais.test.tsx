import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Canais } from './Canais';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

it('shows a safe OAuth error from the SPA hash route and removes the result query', async () => {
  window.history.replaceState({}, '', '/#/canais?youtube=erro&motivo=estado');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ configured: false, channels: [] }))));

  render(<Canais />);

  expect(await screen.findByRole('status')).toHaveTextContent('A tentativa de conexao expirou ou ja foi usada.');
  expect(window.location.hash).toBe('#/canais');
});

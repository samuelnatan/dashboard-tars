import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ConnectionsSettings } from './ConnectionsSettings';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('sets a key through the protected API, clears the input and never renders key material', async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); requests.push({ url, init });
    if (!init) return Response.json({ providers: [{ id: 'fish', displayName: 'Fish Audio', configured: false, state: 'not-tested', lastTestAt: null, model: null, scopes: [] }], official: [] });
    return Response.json({ providers: [{ id: 'fish', displayName: 'Fish Audio', configured: true, state: 'not-tested', lastTestAt: null, model: null, scopes: [] }], official: [] });
  }));
  render(<ConnectionsSettings />);
  const input = await screen.findByLabelText('Set or replace API key');
  await userEvent.type(input, 'synthetic-secret-value');
  await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
  await waitFor(() => expect(requests.some(request => request.url.endsWith('/secret'))).toBe(true));
  const mutation = requests.find(request => request.url.endsWith('/secret'))!;
  expect(new Headers(mutation.init?.headers).get('x-painel')).toBe('1');
  expect(JSON.parse(String(mutation.init?.body))).toEqual({ secret: 'synthetic-secret-value' });
  expect(input).toHaveValue('');
  expect(document.body.textContent).not.toContain('synthetic-secret-value');
});

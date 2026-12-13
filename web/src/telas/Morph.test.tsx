import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { lerSecaoMorph } from '../lib/rota';
import { renderizarApp } from '../teste/renderizar';

afterEach(() => { window.location.hash = '#/'; });

it('keeps TARS navigation and links unchanged', async () => {
  renderizarApp(undefined, '#/');
  const nav = await screen.findByRole('navigation', { name: 'Áreas do painel' });
  const href = (nome: string) => within(nav).getByRole('link', { name: nome }).getAttribute('href');
  expect(href('Home')).toBe('#/');
  expect(href('Foco')).toBe('#/foco');
  expect(href('Review Center')).toBe('#/revisao');
  expect(href('Canais')).toBe('#/canais');
  expect(href('LowTicket')).toBe('#/lowticket');
  expect(within(nav).queryByRole('link', { name: 'Roteiro' })).toBeNull();
});

it('switches to the MORPH shell via the selector with its own audiovisual navigation', async () => {
  renderizarApp(undefined, '#/');
  await userEvent.click(await screen.findByRole('button', { name: /Trocar de aplicação/ }));
  await userEvent.click(screen.getByRole('link', { name: /MORPH Studio/ }));
  // O hash é do roteador: o clique em um link muda a rota sem recarregar.
  act(() => { window.dispatchEvent(new HashChangeEvent('hashchange')); });
  const nav = await screen.findByRole('navigation', { name: 'Áreas do MORPH Studio' });
  expect(within(nav).getByRole('link', { name: 'Voz e narração' })).toHaveAttribute('href', '#/morph/voz');
  expect(within(nav).getByRole('link', { name: 'Estúdio' })).toHaveAttribute('aria-current', 'page');
  expect(within(nav).getByRole('link', { name: 'Review Center' })).toHaveAttribute('href', '#/revisao');
  expect(within(nav).queryByRole('link', { name: 'Canais' })).toBeNull();
  expect(document.querySelector('.casca')).toHaveAttribute('data-app', 'morph');
  expect(screen.getByRole('heading', { level: 1, name: 'Estúdio' })).toBeInTheDocument();
});

it('opens a MORPH section by hash and falls back to the overview for unknown ones', async () => {
  renderizarApp(undefined, '#/morph/render');
  expect(await screen.findByRole('heading', { level: 1, name: 'Render' })).toBeInTheDocument();
  expect(lerSecaoMorph('#/morph/nada')).toBe('estudio');
  expect(lerSecaoMorph('#/morph')).toBe('estudio');
  expect(lerSecaoMorph('#/morph/voz?x=1')).toBe('voz');
});

it('returns to TARS with Review Center intact', async () => {
  renderizarApp(undefined, '#/revisao');
  const nav = await screen.findByRole('navigation', { name: 'Áreas do painel' });
  expect(within(nav).getByRole('link', { name: 'Review Center' })).toHaveAttribute('aria-current', 'page');
  expect(document.querySelector('.casca')).toHaveAttribute('data-app', 'tars');
});

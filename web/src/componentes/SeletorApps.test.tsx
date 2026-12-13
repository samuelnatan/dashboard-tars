import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { SeletorApps } from './SeletorApps';

it('lists the applications as links and marks the current one', async () => {
  render(<SeletorApps atual="tars" />);
  const botao = screen.getByRole('button', { name: /Aplicação: TARS/ });
  expect(botao).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(botao);
  expect(botao).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('link', { name: /TARS/ })).toHaveAttribute('aria-current', 'true');
  expect(screen.getByRole('link', { name: /MORPH Studio/ })).toHaveAttribute('href', '#/morph');
});

it('closes on Escape and returns focus to the button', async () => {
  render(<SeletorApps atual="morph" />);
  const botao = screen.getByRole('button', { name: /Aplicação: MORPH Studio/ });
  await userEvent.click(botao);
  await userEvent.keyboard('{Escape}');
  expect(botao).toHaveAttribute('aria-expanded', 'false');
  expect(botao).toHaveFocus();
});

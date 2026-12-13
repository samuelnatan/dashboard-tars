import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import licencasMd from '../../../engine/motor-morph/LICENCAS.md?raw';
import { inventarioLicencasMorph } from '../dados/provenienciaMorph';
import { renderizarApp } from '../teste/renderizar';

function extrairPrimeiraColunaDaSecao(markdown: string, tituloSecao: string): string[] {
  const linhas = markdown.split(/\r?\n/);
  const inicio = linhas.findIndex((l) => l.trim() === tituloSecao);
  if (inicio < 0) throw new Error(`Seção ausente em LICENCAS.md: ${tituloSecao}`);
  const itens: string[] = [];
  let emTabela = false;
  for (let i = inicio + 1; i < linhas.length; i += 1) {
    const linha = linhas[i]!.trim();
    if (linha.startsWith('## ')) break;
    if (!linha.startsWith('|')) continue;
    if (/^\|\s*---/.test(linha)) {
      emTabela = true;
      continue;
    }
    if (!emTabela) continue;
    const celula = linha.split('|')[1]?.trim();
    if (celula) itens.push(celula);
  }
  return itens;
}

afterEach(() => {
  window.location.hash = '#/';
});

it('renders provenance origin, commit, mandatory GPL/GSAP/CC BY notices, and unknown gaps on #/morph/proveniencia', async () => {
  renderizarApp(undefined, '#/morph/proveniencia');

  expect(await screen.findByRole('heading', { level: 1, name: 'Proveniência e licenças' })).toBeInTheDocument();

  const nav = screen.getByRole('navigation', { name: 'Áreas do MORPH Studio' });
  const linkProv = within(nav).getByRole('link', { name: 'Proveniência e licenças' });
  expect(linkProv).toHaveAttribute('href', '#/morph/proveniencia');
  expect(linkProv).toHaveAttribute('aria-current', 'page');

  expect(screen.getByText('https://github.com/Suaviiiii/PANDORA-Studio')).toBeInTheDocument();
  expect(screen.getByText('8ea525b62651d3cd618de88edeed20f969befdf6')).toBeInTheDocument();
  expect(screen.getByText(/Suavi \(github\.com\/Suaviiiii\)/)).toBeInTheDocument();

  // Avisos obrigatórios
  expect(screen.getByRole('heading', { level: 3, name: /FFmpeg em processo separado \(GPL-3\.0 \/ GPLv3\+\)/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: /GSAP 3\.14\.2 e plugins/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: /Crédito obrigatório em áudio e amostras CC BY 4\.0/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: /Lacunas de licença declaradas como desconhecidas/ })).toBeInTheDocument();

  // Fronteira de UI (portar vs montar isolado) incluindo desbloqueio de OCE-66
  expect(screen.getByRole('heading', { level: 2, name: /Fronteira de UI das telas externas/ })).toBeInTheDocument();
  expect(screen.getByText(/docs\/morph\/33-fronteira-ui-telas\.md/)).toBeInTheDocument();
  expect(screen.getByText(/projeto_linha \(OCE-66\)/)).toBeInTheDocument();
});

it('covers 100% of LICENCAS.md components and reports gaps as unknown without inventing licenses', async () => {
  renderizarApp(undefined, '#/morph/proveniencia');
  await screen.findByRole('heading', { level: 1, name: 'Proveniência e licenças' });

  const pacotesMotion = extrairPrimeiraColunaDaSecao(licencasMd, '## Estilos de motion que vão junto');
  const itensInstalador = extrairPrimeiraColunaDaSecao(licencasMd, '## Baixado pelo instalador, das fontes oficiais');

  expect(pacotesMotion.length).toBe(18);
  expect(itensInstalador.length).toBe(18);

  const textoPagina = document.body.textContent ?? '';
  for (const pacote of pacotesMotion) {
    expect(textoPagina).toContain(pacote);
  }
  for (const dep of itensInstalador) {
    const prefixo = dep.split('(')[0]!.trim();
    expect(textoPagina).toContain(prefixo);
  }

  // Demais seções canônicas de LICENCAS.md
  for (const esperado of [
    'opentype.js',
    'simplex-noise',
    '_comum/pandora.js',
    'GSAP 3.14.2',
    'omnivoice_motor/',
    'História de palito',
    'three.js r170',
    'pandora/web/nova',
    'Pinyon Script',
    'Archify 3.3.4',
    'guias/roteiro/humanizar.md',
    'guias/roteiro/escrita-com-voz.md',
    'copia-de-estilo.mp4',
    'exemplo-corte.mp4',
    'mascote-poses.jpg',
    'Carefree',
    'FLEURS',
    'RVM',
    'GroundingDINO',
  ]) {
    expect(textoPagina).toContain(esperado);
  }

  // Lacunas explícitas marcadas como desconhecidas
  const lacunas = inventarioLicencasMorph.filter((i) => !i.licencaCompleta);
  expect(lacunas.length).toBeGreaterThanOrEqual(4);
  for (const lacuna of lacunas) {
    expect(lacuna.licenca.toLowerCase()).toMatch(/desconhecida|não embutida/);
  }
});

it('filters inventory by unknown license gaps and search text', async () => {
  renderizarApp(undefined, '#/morph/proveniencia');
  await screen.findByRole('heading', { level: 1, name: 'Proveniência e licenças' });

  const total = inventarioLicencasMorph.length;
  const totalLacunas = inventarioLicencasMorph.filter((i) => !i.licencaCompleta).length;

  await userEvent.click(screen.getByRole('button', { name: 'Lacunas desconhecidas' }));
  expect(screen.getByText(new RegExp(`Exibindo ${totalLacunas} de ${total} componentes`))).toBeInTheDocument();
  expect(screen.getByText(/GroundingDINO e SAM 2/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Todos' }));
  const campo = screen.getByPlaceholderText(/Filtrar por componente/);
  await userEvent.type(campo, 'ffmpeg');
  expect(screen.getByText(new RegExp(`Exibindo 1 de ${total} componentes`))).toBeInTheDocument();
  expect(screen.getByText(/FFmpeg 7\.1/)).toBeInTheDocument();
});

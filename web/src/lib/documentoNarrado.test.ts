import { expect, it } from 'vitest';
import { blocosNarrados, estruturaNarrativa } from './documentoNarrado';

it('usa o marcador do MORPH na ordem da fonte e respeita os limites Markdown', () => {
  const roteiro = [
    '# Episódio', '', '*v002*', '', '## B01 — Gancho', '', 'Primeiro **parágrafo**.', '',
    '```md', '## B99 — Exemplo', '```', '',
    '## CTA1', '', 'Veja o [guia][fonte].', '', '[fonte]: https://example.org/guia',
    '', '### B02 — Fechamento', '', 'Último parágrafo.',
  ].join('\r\n');
  const blocos = blocosNarrados(roteiro);
  expect(blocos.map(({ id, titulo, linha }) => [id, titulo, linha])).toEqual([
    ['B01', 'B01 — Gancho', 5], ['CTA1', 'CTA1', 13], ['B02', 'B02 — Fechamento', 19],
  ]);
  expect(blocos[0]?.markdown).toContain('Primeiro **parágrafo**.');
  expect(blocos[0]?.markdown).not.toContain('Último parágrafo.');
  expect(blocos[1]?.markdown).toContain('[fonte]: https://example.org/guia');
  expect(blocos[1]?.linhasParagrafos).toEqual([1]);
});

it('deixa documentos sem marcadores em Normal e recusa IDs ambíguos', () => {
  expect(blocosNarrados('# Legado\n\n## Gancho\n\nTexto')).toEqual([]);
  expect(blocosNarrados('## B01\n\nTexto\n\n## B01\n\nRepetido')).toEqual([]);
});

it('mantém a estrutura editorial como fonte de metadados por bloco', () => {
  const estrutura = estruturaNarrativa('# Estrutura\n\nDuração estimada: 45 s\n\n## B02\n\nVirada\n\n## B01\n\nPromessa');
  expect(estrutura.introducao).toContain('Duração estimada: 45 s');
  expect(estrutura.blocos.get('B01')).toBe('Promessa');
  expect(estrutura.blocos.get('B02')).toBe('Virada');
  expect(estrutura.blocos.has('CTA1')).toBe(false);
});

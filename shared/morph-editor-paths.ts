/**
 * Contrato único de caminhos de asset do snapshot editor (OCE-66/OCE-67).
 * Importado pela UI (TimelineMorph) e pelo servidor (editor-contract, executor): as duas pontas aceitam exatamente o mesmo conjunto.
 *
 * Aceito (sempre relativo ao projeto MORPH, separador `/`, sem normalização silenciosa):
 *  - `assets/…`, `midia/…`, `cenas/…`, `saida/…` (namespaces históricos);
 *  - `media/shots/<arquivo>.mp4` (um único nível, como o manifesto canônico do Brain);
 *  - `audio/narracao.wav` (nome fixo).
 * Recusado: vazio, NUL, barra invertida, absoluto, letra de unidade, segmento vazio/`.`/`..`, caracteres fora de [A-Za-z0-9._/-],
 * mais de 240 caracteres e qualquer outro prefixo.
 */
const CARACTERES = /^[A-Za-z0-9._/-]{1,240}$/;
const NAMESPACES = /^(assets|midia|cenas|saida)\//;
const SHOT = /^media\/shots\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/;
const NARRACAO = 'audio/narracao.wav';

export function caminhoAssetEditorValido(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !valor || valor.includes('\0') || valor.includes('\\') || valor.startsWith('/') || /^[A-Za-z]:/.test(valor)) return false;
  if (!CARACTERES.test(valor) || valor.split('/').some(p => !p || p === '.' || p === '..')) return false;
  return NAMESPACES.test(valor) || SHOT.test(valor) || valor === NARRACAO;
}

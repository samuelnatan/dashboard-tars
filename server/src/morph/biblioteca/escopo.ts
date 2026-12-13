/**
 * Exclusões explícitas da Creative Library (decisões D-01 e da issue OCE-63): o OmniVoice e a vitrine da versão paga ficam
 * fora do catálogo. O filtro olha ids, nomes e pastas; quem passa por ele nunca entra, mesmo que a fonte traga a linha.
 */
const OMNIVOICE = /omni[\s_.-]*voice/i;
const VITRINE = /(^|[^a-z])vitrine([^a-z]|$)/i;

export function motivoDeExclusao(...textos: string[]): string | null {
  const t = textos.join(' ');
  if (OMNIVOICE.test(t)) return 'OmniVoice fica fora do MORPH';
  if (VITRINE.test(t)) return 'vitrine da versão paga fica fora do MORPH';
  return null;
}

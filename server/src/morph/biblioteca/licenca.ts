import type { LicencaBiblioteca } from '../../../../shared/morph-biblioteca.js';

/** Classifica o texto de licença sem inventar: o que não for reconhecido fica `desconhecida`. */
export function classificarLicenca(texto: string): LicencaBiblioteca {
  const t = texto.trim();
  if (/^pr[óo]pria\b/i.test(t)) return { texto: t, categoria: 'propria' };
  if (/\b(apache|mit|bsd|ofl|cc0|dom[íi]nio p[úu]blico)\b/i.test(t)) return { texto: t, categoria: 'permissiva' };
  return { texto: t || 'não informada', categoria: 'desconhecida' };
}

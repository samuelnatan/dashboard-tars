import { parse } from 'yaml';

export function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

export function cadastroBrain(documento: string) {
  const cabecalho = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(documento)?.[1];
  if (!cabecalho) throw new Error('Cadastro sem frontmatter.');
  const cadastro = parse(cabecalho);
  if (!Array.isArray(cadastro?.projetos)) throw new Error('Cadastro sem projetos.');
  return { projetos: cadastro.projetos as Record<string, unknown>[], historico: cadastro.ofertas_historico as unknown };
}

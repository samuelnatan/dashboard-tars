import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

/** Tabela lida de um arquivo do legado, sem interpretar: colunas e células exatamente como estão. */
export interface ArquivoLegado { arquivo: string; formato: 'csv' | 'md'; colunas: string[]; linhas: string[][] }

export interface FonteLegado {
  arquivo: string;
  formato: 'csv' | 'md';
  /** Tipo fixo da fonte; senão vem da coluna `tipo`. */
  tipoFixo?: 'estilo' | 'tipo_roteiro' | 'personagem' | 'template';
  /** Coluna do identificador do legado; sem ela, o identificador vem do nome. */
  colId?: string;
}

/**
 * Onde o legado mora, relativo à pasta do estúdio no TARS-BRAIN (`03-recursos/FERRAMENTAS/STUDIO`). Arquivo ausente é
 * registrado como ausente, nunca criado.
 */
export const fontesLegado: FonteLegado[] = [
  { arquivo: 'estilos/ESTILOS.md', formato: 'md', tipoFixo: 'estilo' },
  { arquivo: 'catalogo/componentes.csv', formato: 'csv', colId: 'id' },
  { arquivo: 'catalogo/capacidades.csv', formato: 'csv', colId: 'id' },
  { arquivo: 'recursos/catalogo.csv', formato: 'csv', colId: 'id' },
  { arquivo: 'roteiros/tipos.csv', formato: 'csv', tipoFixo: 'tipo_roteiro', colId: 'id' },
  { arquivo: 'personagens/personagens.csv', formato: 'csv', tipoFixo: 'personagem', colId: 'id' },
  { arquivo: 'templates/templates.csv', formato: 'csv', tipoFixo: 'template', colId: 'id' },
];

export class ErroLegado extends Error {}

/** CSV com aspas duplas, vírgula, quebra de linha dentro de aspas e `""` escapado. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const linhas: string[][] = [];
  let celula = '', linha: string[] = [], aspas = false, tocou = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (aspas) {
      if (c === '"') { if (t[i + 1] === '"') { celula += '"'; i++; } else aspas = false; } else celula += c;
    } else if (c === '"' && celula === '') { aspas = true; tocou = true; }
    else if (c === ',') { linha.push(celula); celula = ''; tocou = true; }
    else if (c === '\n') { if (tocou || celula !== '' || linha.length) { linha.push(celula); linhas.push(linha); } celula = ''; linha = []; tocou = false; }
    else { celula += c; tocou = true; }
  }
  if (aspas) throw new ErroLegado('CSV com aspas sem fechar');
  if (tocou || celula !== '' || linha.length) { linha.push(celula); linhas.push(linha); }
  return linhas;
}

const precisaAspas = /[",\n\r]/;
export function serializarCsv(colunas: string[], linhas: string[][]): string {
  const cel = (v: string) => precisaAspas.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v;
  return [colunas, ...linhas].map(l => l.map(cel).join(',')).join('\n') + '\n';
}

const celulasMd = (l: string): string[] => {
  const s = l.trim().replace(/^\|/, '').replace(/\|$/, '');
  const out: string[] = []; let atual = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { atual += '\\|'; i++; } else if (s[i] === '|') { out.push(atual.trim()); atual = ''; } else atual += s[i];
  }
  out.push(atual.trim());
  return out;
};

/** Lê a primeira tabela Markdown do texto (cabeçalho, separador `---` e linhas). Células guardam o texto cru, links incluídos. */
export function lerTabelaMd(texto: string): { colunas: string[]; linhas: string[][] } {
  const ls = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const i = ls.findIndex((l, k) => l.trim().startsWith('|') && /^\s*\|?\s*:?-{3,}/.test(ls[k + 1] ?? ''));
  if (i < 0) throw new ErroLegado('nenhuma tabela Markdown encontrada');
  const colunas = celulasMd(ls[i]!);
  const linhas: string[][] = [];
  for (let k = i + 2; k < ls.length && ls[k]!.trim().startsWith('|'); k++) linhas.push(celulasMd(ls[k]!));
  return { colunas, linhas };
}

export function serializarTabelaMd(colunas: string[], linhas: string[][]): string {
  return [colunas, colunas.map(() => '---'), ...linhas].map(l => `| ${l.join(' | ')} |`).join('\n') + '\n';
}

/** Lê as fontes que existirem sob `raizEstudio`, só leitura. Devolve também as que faltam. */
export function lerLegado(raizEstudio: string): { arquivos: ArquivoLegado[]; ausentes: string[] } {
  const raiz = resolve(raizEstudio);
  const arquivos: ArquivoLegado[] = [], ausentes: string[] = [];
  for (const f of fontesLegado) {
    const alvo = resolve(raiz, f.arquivo);
    if (!alvo.startsWith(raiz + sep)) throw new ErroLegado('fonte fora da raiz');
    if (!existsSync(alvo)) { ausentes.push(f.arquivo); continue; }
    const texto = readFileSync(alvo, 'utf8');
    let colunas: string[], linhas: string[][];
    if (f.formato === 'md') ({ colunas, linhas } = lerTabelaMd(texto));
    else {
      const t = lerCsv(texto);
      if (!t.length) throw new ErroLegado(`${f.arquivo}: arquivo vazio`);
      colunas = t[0]!; linhas = t.slice(1);
    }
    if (new Set(colunas).size !== colunas.length) throw new ErroLegado(`${f.arquivo}: colunas repetidas`);
    linhas.forEach((l, n) => { if (l.length > colunas.length) throw new ErroLegado(`${f.arquivo}: linha ${n + 1} tem mais células que colunas`); });
    arquivos.push({ arquivo: f.arquivo, formato: f.formato, colunas, linhas: linhas.map(l => l.concat(Array(colunas.length - l.length).fill(''))) });
  }
  return { arquivos, ausentes };
}

export const caminhoDe = (raiz: string, arquivo: string): string => join(raiz, ...arquivo.split('/'));

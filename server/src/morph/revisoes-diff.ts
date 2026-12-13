import { createHash } from 'node:crypto';

/** JSON canônico (chaves ordenadas, sem espaços): a mesma timeline sempre gera o mesmo hash. */
export function canonico(valor: unknown): string {
  return JSON.stringify(ordenar(valor));
}
function ordenar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === 'object') {
    const saida: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const item = (v as Record<string, unknown>)[k];
      if (item !== undefined) saida[k] = ordenar(item);
    }
    return saida;
  }
  return v;
}
export const sha256Texto = (t: string | Buffer): string => createHash('sha256').update(t).digest('hex');

export interface AtivoTimeline { id: string; sha256: string; papel: string | null }
export type Timeline = Record<string, unknown> & {
  cenas?: { id: string }[]; clipes?: { id: string }[]; audio?: { id: string }[];
  composicao?: Record<string, unknown>; ativos?: AtivoTimeline[];
};

export interface DiffColecao { adicionados: string[]; removidos: string[]; alterados: string[] }
export interface ResumoDiff {
  cenas: DiffColecao; clipes: DiffColecao; audio: DiffColecao;
  composicao: { alteradas: string[] };
  ativos: { adicionados: string[]; removidos: string[] };
  total: number; texto: string;
}

function porId(lista: unknown): Map<string, string> {
  const m = new Map<string, string>();
  if (Array.isArray(lista)) for (const x of lista) if (x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string') m.set((x as { id: string }).id, canonico(x));
  return m;
}
function colecao(a: unknown, b: unknown): DiffColecao {
  const antes = porId(a), depois = porId(b);
  return {
    adicionados: [...depois.keys()].filter(k => !antes.has(k)).sort(),
    removidos: [...antes.keys()].filter(k => !depois.has(k)).sort(),
    alterados: [...depois.keys()].filter(k => antes.has(k) && antes.get(k) !== depois.get(k)).sort(),
  };
}
function chaveAtivo(a: unknown): Map<string, string> {
  const m = new Map<string, string>();
  if (Array.isArray(a)) for (const x of a) if (x && typeof x === 'object') m.set(`${(x as AtivoTimeline).id}@${(x as AtivoTimeline).sha256}`, '');
  return m;
}

/** Diferenças entre duas timelines por cena, clipe, áudio, composição e ativos. `antes` nulo = revisão inicial. */
export function resumirDiff(antes: Timeline | null, depois: Timeline): ResumoDiff {
  const a = antes ?? {};
  const cenas = colecao(a.cenas, depois.cenas), clipes = colecao(a.clipes, depois.clipes), audio = colecao(a.audio, depois.audio);
  const ca = (a.composicao ?? {}) as Record<string, unknown>, cd = (depois.composicao ?? {}) as Record<string, unknown>;
  const alteradas = [...new Set([...Object.keys(ca), ...Object.keys(cd)])].filter(k => canonico(ca[k]) !== canonico(cd[k])).sort();
  const aa = chaveAtivo(a.ativos), ad = chaveAtivo(depois.ativos);
  const ativos = { adicionados: [...ad.keys()].filter(k => !aa.has(k)).sort(), removidos: [...aa.keys()].filter(k => !ad.has(k)).sort() };
  const cont = (c: DiffColecao) => c.adicionados.length + c.removidos.length + c.alterados.length;
  const total = cont(cenas) + cont(clipes) + cont(audio) + alteradas.length + ativos.adicionados.length + ativos.removidos.length;
  const partes: string[] = [];
  const dizer = (nome: string, c: DiffColecao) => { if (cont(c)) partes.push(`${nome}: +${c.adicionados.length} −${c.removidos.length} ~${c.alterados.length}`); };
  dizer('cenas', cenas); dizer('clipes', clipes); dizer('áudio', audio);
  if (alteradas.length) partes.push(`composição: ${alteradas.join(', ')}`);
  if (ativos.adicionados.length || ativos.removidos.length) partes.push(`ativos: +${ativos.adicionados.length} −${ativos.removidos.length}`);
  return { cenas, clipes, audio, composicao: { alteradas }, ativos, total, texto: partes.length ? partes.join('; ') : antes ? 'Sem diferenças.' : 'Revisão inicial.' };
}

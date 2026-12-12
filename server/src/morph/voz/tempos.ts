import type { LegendaCue, PalavraTempo } from '../../../../shared/morph.js';

export class TemposInvalidos extends Error {}

/** Lê a saída do Whisper do Motor MORPH ({"palavras":[{t, ini, fim}]}) e confere: tempos finitos, em ordem, sem palavra negativa. */
export function lerPalavrasWhisper(bruto: unknown, duracaoAudio?: number): PalavraTempo[] {
  const lista = (bruto as { palavras?: unknown })?.palavras;
  if (!Array.isArray(lista) || lista.length === 0) throw new TemposInvalidos('O Whisper não devolveu palavras.');
  let anterior = 0;
  const palavras = lista.map((p, i): PalavraTempo => {
    const { t, ini, fim } = p as Record<string, unknown>;
    if (typeof t !== 'string' || !t.trim() || typeof ini !== 'number' || typeof fim !== 'number' || !Number.isFinite(ini) || !Number.isFinite(fim) || ini < 0 || fim < ini) {
      throw new TemposInvalidos(`Palavra ${i + 1} com tempo inválido.`);
    }
    if (ini + 0.01 < anterior) throw new TemposInvalidos(`Palavra ${i + 1} começa antes da anterior.`);
    anterior = ini;
    return { t: t.trim(), ini, fim };
  });
  if (duracaoAudio !== undefined && palavras[palavras.length - 1]!.fim > duracaoAudio + 1) throw new TemposInvalidos('Os tempos passam da duração do áudio.');
  return palavras;
}

export interface OpcoesLegenda { maxCaracteres?: number; maxLinhas?: number; maxSegundos?: number; pausaCorte?: number }

/** Legenda a partir das palavras reais da narração: quebra por tamanho, duração e pausa; o tempo é o da fala, não estimado. */
export function gerarLegendas(palavras: PalavraTempo[], o: OpcoesLegenda = {}): LegendaCue[] {
  const maxC = (o.maxCaracteres ?? 42) * (o.maxLinhas ?? 2), maxS = o.maxSegundos ?? 6, pausa = o.pausaCorte ?? 0.6;
  const cues: LegendaCue[] = [];
  let atual: PalavraTempo[] = [];
  const fechar = () => {
    if (!atual.length) return;
    cues.push({ indice: cues.length + 1, ini: atual[0]!.ini, fim: atual[atual.length - 1]!.fim, texto: atual.map(p => p.t).join(' ') });
    atual = [];
  };
  for (const p of palavras) {
    const ultima = atual[atual.length - 1];
    const texto = atual.map(x => x.t).join(' ');
    if (ultima && (p.ini - ultima.fim > pausa || texto.length + 1 + p.t.length > maxC || p.fim - atual[0]!.ini > maxS)) fechar();
    atual.push(p);
    if (/[.!?…]$/.test(p.t)) fechar();
  }
  fechar();
  return cues;
}

const dois = (n: number, c = 2) => String(n).padStart(c, '0');
function marca(s: number, sep: ',' | '.'): string {
  const ms = Math.round(s * 1000);
  return `${dois(Math.floor(ms / 3_600_000))}:${dois(Math.floor(ms / 60_000) % 60)}:${dois(Math.floor(ms / 1000) % 60)}${sep}${dois(ms % 1000, 3)}`;
}
export const paraSrt = (cues: LegendaCue[]) => cues.map(c => `${c.indice}\n${marca(c.ini, ',')} --> ${marca(c.fim, ',')}\n${c.texto}\n`).join('\n');
export const paraVtt = (cues: LegendaCue[]) => `WEBVTT\n\n${cues.map(c => `${marca(c.ini, '.')} --> ${marca(c.fim, '.')}\n${c.texto}\n`).join('\n')}`;

/**
 * Problemas que a conferência acha nos tempos de um Whisper real: palavra com letra quebrada (U+FFFD), palavras além do fim do
 * áudio e palavras que se sobrepõem. Lista vazia = pode virar legenda. Com problema, refaça a escuta (janela menor) em vez de usar.
 */
export function diagnosticarTempos(palavras: PalavraTempo[], duracaoAudio: number): string[] {
  const achados: string[] = [];
  const quebradas = palavras.filter(p => p.t.includes('�')).length;
  if (quebradas) achados.push(`${quebradas} palavra(s) com letra quebrada: use o roteiro para o texto`);
  const alem = palavras.filter(p => p.ini > duracaoAudio + 0.5).length;
  if (alem) achados.push(`${alem} palavra(s) começam depois do fim do áudio (${duracaoAudio.toFixed(1)} s)`);
  const sobre = palavras.filter((p, i) => i > 0 && p.ini + 0.03 < palavras[i - 1]!.fim).length;
  if (sobre) achados.push(`${sobre} palavra(s) sobrepostas à anterior`);
  const ultima = palavras[palavras.length - 1];
  if (ultima && ultima.fim > duracaoAudio + 1) achados.push(`o último tempo (${ultima.fim.toFixed(1)} s) passa da duração do áudio`);
  return achados;
}

/** Troca o texto de cada palavra pelo do roteiro, mantendo os tempos. Só quando a contagem de palavras bate (senão, não adivinha). */
export function aplicarRoteiro(palavras: PalavraTempo[], roteiro: string): PalavraTempo[] {
  const alvo = roteiro.trim().split(/\s+/).filter(Boolean);
  if (alvo.length !== palavras.length) throw new TemposInvalidos(`O roteiro tem ${alvo.length} palavras e a escuta achou ${palavras.length}: não dá para alinhar sem adivinhar.`);
  return palavras.map((p, i) => ({ ...p, t: alvo[i]! }));
}

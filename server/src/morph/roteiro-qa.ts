import type { AchadoQa, CriterioQa, QaRoteiro, VereditoQa } from '../../../shared/morph-roteiro.js';
import { sha256 } from './dna-compilador.js';

/**
 * QA criativo do roteiro narrado (OCE-61, complemento B): naturalidade, estrutura, coerência com o DNA e separação entre fala e
 * documentação técnica. É texto puro e determinístico (sem modelo, sem custo): as regras de naturalidade vêm do guia Humanizer do
 * motor (engine/motor-morph/guias/roteiro/humanizar.md). Dá um sinal para a pessoa que aprova o portão; não aprova nada e não
 * substitui o QA técnico (FFprobe) nem o QA audiovisual de voz, sincronia e sound design, que são de etapas posteriores.
 */

export interface MetasQa {
  /** Palavras por minuto de referência para estimar a duração da fala. */
  ppm: number;
  duracaoMinimaS: number | null;
  blocosMinimos: number;
  exigirCta: boolean;
  maximoPalavrasBloco: number | null;
  termosProibidos: string[];
}
export const metasPadrao: MetasQa = { ppm: 145, duracaoMinimaS: null, blocosMinimos: 3, exigirCta: false, maximoPalavrasBloco: null, termosProibidos: [] };

/** Vocabulário de parâmetros do DNA que o QA entende (qualquer seção da etapa de roteiro; vale o sufixo depois do ponto). */
export function metasDoDna(parametros: Record<string, { valor: unknown }>): MetasQa {
  const m = { ...metasPadrao };
  for (const [k, p] of Object.entries(parametros)) {
    const nome = k.split('.').at(-1)!;
    const v = p.valor;
    if (nome === 'ppm' && typeof v === 'number' && v > 60 && v < 300) m.ppm = v;
    else if (nome === 'duracao_minima_s' && typeof v === 'number' && v > 0) m.duracaoMinimaS = v;
    else if (nome === 'blocos_minimos' && typeof v === 'number' && v >= 1) m.blocosMinimos = Math.floor(v);
    else if (nome === 'exigir_cta' && typeof v === 'boolean') m.exigirCta = v;
    else if (nome === 'maximo_palavras_bloco' && typeof v === 'number' && v > 0) m.maximoPalavrasBloco = v;
    else if (nome === 'termos_proibidos' && Array.isArray(v)) m.termosProibidos = v.map(x => String(x).trim()).filter(Boolean);
  }
  return m;
}

export interface BlocoDoRoteiro { id: string; titulo: string; fala: string; bruto: string; linha: number }

const CABECALHO = /^#{2,6}\s+((?:B|CTA)\d{1,3})(?![\w])\s*(.*)$/i;
export function blocosDoRoteiro(markdown: string): BlocoDoRoteiro[] {
  const linhas = markdown.replace(/^﻿/, '').split(/\r?\n/);
  const blocos: BlocoDoRoteiro[] = [];
  let atual: { id: string; titulo: string; linha: number; corpo: string[] } | null = null;
  let cerca = false;
  const fechar = () => { if (atual) blocos.push({ id: atual.id, titulo: atual.titulo, linha: atual.linha, bruto: atual.corpo.join('\n'), fala: falaDe(atual.corpo.join('\n')) }); };
  linhas.forEach((l, i) => {
    if (/^\s*```/.test(l)) cerca = !cerca;
    const m = !cerca && CABECALHO.exec(l);
    if (m) { fechar(); atual = { id: m[1]!.toUpperCase(), titulo: m[2]!.trim(), linha: i + 1, corpo: [] }; } else atual?.corpo.push(l);
  });
  fechar();
  return blocos;
}

/** Texto realmente falado: sem ênfase, links, citações de marcação e linhas de documentação técnica. */
function falaDe(bruto: string): string {
  return bruto.split('\n').filter(l => !/^\s*(\||>|<!--|---|```)/.test(l) && !DIRECAO_LINHA.test(l))
    .map(l => l.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#]/g, '').trim()).filter(Boolean).join(' ');
}

const DIRECAO_LINHA = /^\s*[-*]?\s*[\[(]?\s*(imagem|cena|corte|b-?roll|plano|c[âa]mera|m[úu]sica|sfx|som|legenda|visual|tela|take|transi[çc][ãa]o|trilha)\b\s*[:\])–—-]/i;
const palavras = (t: string) => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
const frases = (t: string) => t.split(/(?<=[.!?…])\s+/).map(s => s.trim()).filter(Boolean);
const trecho = (t: string, i: number, n = 90) => t.slice(Math.max(0, i - 20), i + n).replace(/\s+/g, ' ').trim();

interface Regra { id: string; severidade: 'bloqueio' | 'aviso'; re: RegExp; mensagem: string }
// \b do JavaScript só conhece ASCII: com acentos (é, ã, ç) a borda falha. Estas bordas valem para letras Unicode.
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const rx = (fonte: string) => new RegExp(fonte.replace(/<B>/g, B).replace(/<E>/g, E), 'iu');
/** Vícios de estrutura e de frase do guia Humanizer (versão em português do Brasil do motor). Um já basta para reescrever. */
const REGRAS_FORTES: Regra[] = [
  { id: 'nao_e_x_e_y', severidade: 'bloqueio', re: rx('<B>n[ãa]o\\s+(?:é|foi|era|são|seria|se trata)<E>[^.!?\\n]{1,80}?[.,;]\\s*(?:é|foi|era|são|mas)<E>|<B>n[ãa]o\\s+(?:apenas|só|somente)<E>[^.!?\\n]{1,80}<B>mas<E>'), mensagem: 'Contraste "não é X, é Y": diga a coisa direto.' },
  { id: 'pista_antes_do_ponto', severidade: 'bloqueio', re: rx('<B>(?:vamos mergulhar|veja só|agora vem a parte interessante|o ponto é o seguinte|para ser sincer[oa]|prepare-se|fica comigo)<E>'), mensagem: 'Pista antes do ponto: tire a pista e fale o ponto.' },
  { id: 'frase_de_efeito', severidade: 'bloqueio', re: rx('<B>(?:e isso muda tudo|pense nisso|essa é a verdadeira lição|a verdade é que tudo muda|isso faz toda a diferença)<E>'), mensagem: 'Frase de efeito que repete o parágrafo.' },
  { id: 'sentenca_profunda', severidade: 'bloqueio', re: rx('<B>(?:no fundo, a quest[ãa]o|o que realmente importa|a linguagem da confian[çc]a|a arquitetura d[aeo]|a moeda d[aeo])<E>'), mensagem: 'Sentença que parece profunda: troque pela afirmação específica.' },
  { id: 'discutir_com_ninguem', severidade: 'aviso', re: rx('<B>(?:não estou dizendo que|voc[êe] pode estar pensando|alguns diriam|a sa[ií]da [óo]bvia seria)<E>'), mensagem: 'Discute com ninguém: se ninguém defendeu a ideia no vídeo, apague.' },
  { id: 'voz_passiva_sem_sujeito', severidade: 'aviso', re: rx('<B>(?:foi decidido que|acredita-se que|sabe-se que|diz-se que|é sabido que)<E>'), mensagem: 'Sujeito escondido: diga quem fez ou quem sabe.' },
  { id: 'abertura_de_video', severidade: 'aviso', re: rx('<B>(?:ol[áa]+,? (?:pessoal|galera)|bem-vindos? ao (?:canal|v[ií]deo)|neste v[ií]deo (?:eu )?(?:vou|vamos|voc[êe] vai))<E>'), mensagem: 'Abertura que anuncia o vídeo em vez de entregar algo útil cedo.' },
];

function procurar(texto: string, r: Regra, bloco: string): AchadoQa[] {
  const g = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
  const achados: AchadoQa[] = [];
  for (const m of texto.matchAll(g)) achados.push({ criterio: 'naturalidade', regra: r.id, severidade: r.severidade, bloco, trecho: trecho(texto, m.index ?? 0), mensagem: r.mensagem });
  return achados;
}

export function avaliarRoteiro(entrada: {
  canal: string; episodio: string; caminho: string; markdown: string; metas?: MetasQa;
  dna?: { versao: number; hash: string; origem: 'morph' | 'legado' } | null; regrasDoDna?: string[]; agora?: Date;
}): QaRoteiro {
  const metas = entrada.metas ?? metasPadrao;
  const blocos = blocosDoRoteiro(entrada.markdown);
  const achados: AchadoQa[] = [];
  const add = (a: Omit<AchadoQa, 'trecho' | 'bloco'> & { trecho?: string | null; bloco?: string | null }) => achados.push({ trecho: null, bloco: null, ...a });

  // ---- Estrutura ----
  if (blocos.length < metas.blocosMinimos) add({ criterio: 'estrutura', regra: 'blocos_minimos', severidade: 'bloqueio', mensagem: `Há ${blocos.length} bloco(s) (B0/B1…, CTA…); a meta é de ao menos ${metas.blocosMinimos}.` });
  const ids = blocos.map(b => b.id);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add({ criterio: 'estrutura', regra: 'bloco_repetido', severidade: 'bloqueio', bloco: id, mensagem: `O bloco ${id} aparece mais de uma vez.` });
  if (blocos.length && !/^B[01]$/.test(blocos[0]!.id)) add({ criterio: 'estrutura', regra: 'abre_sem_gancho', severidade: 'aviso', bloco: blocos[0]!.id, mensagem: 'O roteiro deve abrir em B0 ou B1 (gancho).' });
  const temCta = blocos.some(b => b.id.startsWith('CTA'));
  if (!temCta) add({ criterio: 'estrutura', regra: 'sem_cta', severidade: metas.exigirCta ? 'bloqueio' : 'aviso', mensagem: 'Não há bloco de CTA no fecho.' });
  const total = blocos.reduce((s, b) => s + palavras(b.fala), 0);
  for (const b of blocos) {
    const n = palavras(b.fala);
    if (n < 8) add({ criterio: 'estrutura', regra: 'bloco_sem_fala', severidade: 'bloqueio', bloco: b.id, mensagem: `O bloco ${b.id} quase não tem fala (${n} palavras).` });
    if (metas.maximoPalavrasBloco && n > metas.maximoPalavrasBloco) add({ criterio: 'coerencia_dna', regra: 'maximo_palavras_bloco', severidade: 'aviso', bloco: b.id, mensagem: `O bloco ${b.id} tem ${n} palavras; o DNA pede no máximo ${metas.maximoPalavrasBloco}.` });
    if (blocos.length > 3 && total > 0 && n / total > 0.5) add({ criterio: 'estrutura', regra: 'bloco_desproporcional', severidade: 'aviso', bloco: b.id, mensagem: `O bloco ${b.id} concentra mais da metade da fala.` });
  }
  const duracaoFalaS = Math.round(total / metas.ppm * 60);
  if (metas.duracaoMinimaS && duracaoFalaS < metas.duracaoMinimaS) add({ criterio: 'coerencia_dna', regra: 'duracao_minima', severidade: 'bloqueio', mensagem: `A fala dura cerca de ${duracaoFalaS} s a ${metas.ppm} ppm; o DNA pede ao menos ${metas.duracaoMinimaS} s.` });

  // ---- Separação: roteiro narrado × documentação técnica audiovisual ----
  for (const b of blocos) {
    for (const l of b.bruto.split('\n')) {
      if (DIRECAO_LINHA.test(l) || /^\s*\|.*\|\s*$/.test(l) || /^\s*\d{1,2}:\d{2}(?::\d{2})?\b/.test(l) || /\[\s*(?:imagem|corte|b-?roll|sfx|m[úu]sica|pausa)[^\]]*\]/i.test(l)) {
        add({ criterio: 'separacao', regra: 'documentacao_na_fala', severidade: 'bloqueio', bloco: b.id, trecho: l.trim().slice(0, 120), mensagem: 'Instrução de imagem, tabela ou timecode dentro do roteiro narrado: vai para a documentação técnica audiovisual.' });
        break;
      }
    }
  }

  // ---- Naturalidade (Humanizer) ----
  const fechos = new Map<string, string[]>();
  for (const b of blocos) {
    for (const r of REGRAS_FORTES) achados.push(...procurar(b.fala, r, b.id).map(a => r.id === 'abertura_de_video' && b !== blocos[0] ? { ...a, severidade: 'aviso' as const } : a));
    const t = (b.fala.match(/[—–]/g) ?? []).length;
    if (t) add({ criterio: 'naturalidade', regra: 'travessao', severidade: t > 2 ? 'bloqueio' : 'aviso', bloco: b.id, mensagem: 'Travessão não existe na fala: use ponto, vírgula ou refaça a frase.' });
    const fs = frases(b.fala);
    const longas = fs.filter(f => palavras(f) > 35);
    for (const f of longas) add({ criterio: 'naturalidade', regra: 'frase_longa_para_fala', severidade: 'aviso', bloco: b.id, trecho: f.slice(0, 100), mensagem: 'Frase longa demais para ser ouvida (mais de 35 palavras).' });
    for (let i = 0; i + 2 < fs.length; i++) {
      const w = (s: string) => s.split(/\s+/)[0]!.toLowerCase().replace(/[^\p{L}]/gu, '');
      if (['ele', 'ela', 'isso', 'voce', 'você', 'nos', 'nós'].includes(w(fs[i]!)) && w(fs[i]!) === w(fs[i + 1]!) && w(fs[i]!) === w(fs[i + 2]!)) {
        add({ criterio: 'naturalidade', regra: 'mesma_abertura_em_fila', severidade: 'aviso', bloco: b.id, trecho: fs[i]!.slice(0, 80), mensagem: 'Três frases seguidas começando igual: junte ou varie o sujeito.' }); break;
      }
    }
    if ((b.fala.match(/\b(?:talvez|possivelmente|de certa forma|em alguns casos|eventualmente)\b/gi) ?? []).length >= 3) add({ criterio: 'naturalidade', regra: 'ressalvas_empilhadas', severidade: 'aviso', bloco: b.id, mensagem: 'Ressalva em cima de ressalva: mantenha só a dúvida real.' });
    if (fs.length) { const u = fs.at(-1)!.toLowerCase().replace(/[^\p{L}\s]/gu, '').trim(); if (palavras(u) >= 3) fechos.set(u, [...(fechos.get(u) ?? []), b.id]); }
  }
  for (const [frase, ondes] of fechos) if (ondes.length >= 2) add({ criterio: 'naturalidade', regra: 'mesmo_fecho_em_varios_blocos', severidade: 'bloqueio', bloco: ondes.join(', '), trecho: frase.slice(0, 100), mensagem: 'A mesma frase de fecho em mais de um bloco é vício de texto de IA.' });
  const todos = blocos.map(b => b.fala).join(' ');
  const tresDeTudo = (todos.match(/(?<![\p{L}\p{N}])[\p{L}-]+, [\p{L}-]+ e [\p{L}-]+(?![\p{L}\p{N}])/gu) ?? []).length;
  if (tresDeTudo > 4) add({ criterio: 'naturalidade', regra: 'tres_de_tudo', severidade: 'aviso', mensagem: `${tresDeTudo} listas de três itens: confira se cada item traz uma ideia diferente.` });
  const w4 = new Map<string, number>();
  const ws = (todos.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  for (let i = 0; i + 3 < ws.length; i++) { const k = ws.slice(i, i + 4).join(' '); w4.set(k, (w4.get(k) ?? 0) + 1); }
  for (const [k, n] of w4) if (n >= 3) { add({ criterio: 'naturalidade', regra: 'repeticao_literal', severidade: 'aviso', trecho: k, mensagem: `A expressão aparece ${n} vezes.` }); break; }

  // ---- Coerência com o DNA ----
  for (const termo of metas.termosProibidos) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
    for (const b of blocos) { const m = re.exec(b.fala); if (m) add({ criterio: 'coerencia_dna', regra: 'termo_proibido', severidade: 'bloqueio', bloco: b.id, trecho: trecho(b.fala, m.index), mensagem: `O termo "${termo}" é proibido pelo DNA do canal.` }); }
  }

  const por = (c: CriterioQa) => achados.filter(a => a.criterio === c);
  const sit = (c: CriterioQa): 'ok' | 'ressalvas' | 'reprovado' | 'nao_avaliado' => {
    if (c === 'coerencia_dna' && !entrada.dna) return 'nao_avaliado';
    const a = por(c);
    return a.some(x => x.severidade === 'bloqueio') ? 'reprovado' : a.length ? 'ressalvas' : 'ok';
  };
  const bloqueios = achados.filter(a => a.severidade === 'bloqueio').length;
  const avisos = achados.length - bloqueios;
  const veredito: VereditoQa = bloqueios ? 'reprovado' : avisos ? 'ressalvas' : 'aprovado';
  const criterios = Object.fromEntries((['naturalidade', 'estrutura', 'coerencia_dna', 'separacao'] as CriterioQa[]).map(c => [c, { situacao: sit(c), achados: por(c) }])) as QaRoteiro['criterios'];
  return {
    contract: 'morph-qa-roteiro', schema_version: 1, canal: entrada.canal, episodio: entrada.episodio, caminho: entrada.caminho, sha256: sha256(entrada.markdown),
    veredito, nota: Math.max(0, 100 - 25 * bloqueios - 5 * avisos), palavras: total, blocos: blocos.length, duracaoFalaS, criterios,
    dna: entrada.dna ?? null, revisaoHumana: (entrada.regrasDoDna ?? []).slice(0, 60), avaliadoEm: (entrada.agora ?? new Date()).toISOString(),
  };
}

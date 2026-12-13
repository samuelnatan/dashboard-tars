import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  contratoBiblioteca, versaoSchemaBiblioteca, type Compatibilidade, type EntradaBiblioteca, type JsonValor, type TipoBiblioteca,
} from '../../../../shared/morph-biblioteca.js';
import { ErroLegado, fontesLegado, lerLegado, type ArquivoLegado, type FonteLegado } from './legado.js';
import { motivoDeExclusao } from './escopo.js';
import { classificarLicenca } from './licenca.js';
import { escapaDaRaiz, validarEntrada } from './schema.js';

export interface LinhaExcluida { arquivo: string; ordem: number; motivo: string }
export interface ResultadoMigracao { entradas: EntradaBiblioteca[]; excluidos: LinhaExcluida[]; avisos: string[]; arquivosLidos: string[]; arquivosAusentes: string[] }

const MAPA_TIPO: Record<string, TipoBiblioteca> = {
  estilo: 'estilo', tipo_roteiro: 'tipo_roteiro', roteiro: 'tipo_roteiro', personagem: 'personagem', musica: 'musica', trilha: 'musica',
  sfx: 'efeito', efeito: 'efeito', template: 'template',
  asset: 'asset', broll: 'asset', imagem: 'asset', fonte: 'asset', voz: 'asset', narracao: 'asset', video: 'asset', audio: 'asset',
};
const TRAVADO = /bloquead|travad|\bpag[oa]\b|exclusiv[oa] da vers[ãa]o paga/i;

export const slug = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._@-]+/g, '-').replace(/^-+|-+$/g, '') || 'item';

/** `[feltro-narrado](estilos/x/README.md)` → `feltro-narrado`. */
const textoDoLink = (c: string): string => /^\[([^\]]+)\]\([^)]*\)$/.exec(c.trim())?.[1] ?? c.trim();

/**
 * Identificador estável de um estilo da tabela Markdown: o destino do link (pasta do estilo), que não muda quando só o
 * rótulo é renomeado. Sem link, cai no texto. O id antigo, derivado do rótulo, continua como alias.
 */
function idDoDestino(c: string): string | null {
  const alvo = /^\[[^\]]+\]\(([^)]+)\)$/.exec(c.trim())?.[1];
  if (!alvo || escapaDaRaiz(alvo)) return null;
  const partes = alvo.split('#')[0]!.split('/').filter(Boolean);
  if (!partes.length) return null;
  const ultimo = partes[partes.length - 1]!;
  const dir = /\.[a-z0-9]+$/i.test(ultimo) && partes.length > 1 ? partes[partes.length - 2]! : ultimo.replace(/\.[a-z0-9]+$/i, '');
  return dir || null;
}

function compatibilidadeDoTexto(t: string): Record<'16:9' | '9:16', Compatibilidade> {
  const v = /\b(vertical|9:16|short|shorts)\b/i.test(t), h = /\b(16:9|horizontal)\b/i.test(t);
  return { '16:9': h ? 'sim' : 'desconhecida', '9:16': v ? 'sim' : 'desconhecida' };
}

function paraEntrada(f: FonteLegado, a: ArquivoLegado, ordem: number, cels: string[]): EntradaBiblioteca {
  const campos: Record<string, string> = Object.fromEntries(a.colunas.map((c, i) => [c, cels[i] ?? '']));
  const md = f.formato === 'md';
  const primeira = a.colunas[0]!;
  const nome = (md ? textoDoLink(campos[primeira]!) : campos.nome || campos[f.colId ?? primeira] || '').trim();
  const estavel = md ? idDoDestino(campos[primeira]!) : null;
  const idLegado = (f.colId && campos[f.colId]) || estavel || nome;
  const tipo: TipoBiblioteca = f.tipoFixo ?? MAPA_TIPO[(campos.tipo ?? '').toLowerCase()] ?? 'componente';
  const statusBruto = (campos.status ?? '').toLowerCase();
  const livre = Object.values(campos).join(' ');
  let estado: EntradaBiblioteca['estado'] = 'importado', motivo: string | null = null;
  if (statusBruto === 'validado') estado = 'funcional';
  else if (/quebrad|falhou|erro/.test(statusBruto)) estado = 'falhou';
  else if (/incompativel|incompatível/.test(statusBruto)) estado = 'incompativel';
  else if (statusBruto === 'incompleto') motivo = 'Marcado como incompleto na fonte.';
  if ((campos.caminho_existe ?? '').toLowerCase() === 'nao') { estado = 'falhou'; motivo = 'A fonte registra que o caminho não existe.'; }
  const travado = TRAVADO.test(md ? livre : `${statusBruto} ${campos.notas ?? ''} ${campos.evidencia ?? ''} ${campos.descricao ?? ''}`);
  if (travado && estado === 'funcional') estado = 'importado';
  const nucleo = new Set(['id', 'nome', 'tipo', 'origem', 'licenca', 'versao', 'caminho', primeira]);
  const parametros: Record<string, JsonValor> = {};
  for (const [k, v] of Object.entries(campos)) if (!nucleo.has(k) && v !== '') parametros[k] = v;
  const codigo = md ? Object.entries(campos).find(([k]) => /^c[óo]digo$/i.test(k))?.[1] : undefined;
  return {
    contract: contratoBiblioteca, schema_version: versaoSchemaBiblioteca, id: `${tipo}:${slug(idLegado)}`, aliases: md && estavel && slug(nome) !== slug(estavel) ? [`${tipo}:${slug(nome)}`] : [], tipo, nome: nome || idLegado,
    familia: md ? 'estudio' : (campos.tipo || tipo), componentes: codigo ? [codigo] : [], engine: campos.engine ?? '', parametros,
    compatibilidade: compatibilidadeDoTexto(livre), versao: campos.versao || 'n/d', formato: md ? 'markdown' : 'csv', amostras: [],
    proveniencia: { origem: campos.origem || campos['projeto exemplo'] || campos.fonte || 'legado', fonte: 'legado', caminho: campos.caminho && !isAbsolute(campos.caminho) && !/^[a-zA-Z]:/.test(campos.caminho) && !escapaDaRaiz(campos.caminho) ? campos.caminho : f.arquivo },
    licenca: classificarLicenca(campos.licenca ?? ''), estado, motivoEstado: motivo, evidencia: statusBruto === 'validado' || campos.caminho_existe ? 'estrutural' : 'nenhuma',
    disponibilidade: travado ? 'indisponivel' : 'disponivel', motivoIndisponibilidade: travado ? 'Marcado como bloqueado, pago ou travado na fonte; o MORPH não destrava.' : null,
    legado: { arquivo: f.arquivo, ordem, campos },
  };
}

/** Migra o legado (tabelas já lidas) para entradas. Falha em vez de perder linha: toda linha vira exatamente uma entrada. */
export function migrarTabelas(arquivos: ArquivoLegado[]): { entradas: EntradaBiblioteca[]; excluidos: LinhaExcluida[]; avisos: string[] } {
  const entradas: EntradaBiblioteca[] = [], excluidos: LinhaExcluida[] = [], avisos: string[] = [], usados = new Map<string, number>();
  for (const a of arquivos) {
    const f = fontesLegado.find(x => x.arquivo === a.arquivo);
    if (!f) throw new ErroLegado(`fonte desconhecida: ${a.arquivo}`);
    a.linhas.forEach((cels, ordem) => {
      // Exclusão explícita: OmniVoice e vitrine paga nunca entram, mesmo que a fonte traga a linha.
      const fora = motivoDeExclusao(...cels);
      if (fora) { excluidos.push({ arquivo: a.arquivo, ordem, motivo: fora }); return; }
      const e = paraEntrada(f, a, ordem, cels);
      const n = (usados.get(e.id) ?? 0) + 1;
      usados.set(e.id, n);
      if (n > 1) { avisos.push(`id repetido ${e.id} em ${a.arquivo} linha ${ordem + 1}: desambiguado`); e.id = `${e.id}~${n}`; }
      const erros = validarEntrada(e);
      if (erros.length) throw new ErroLegado(`${a.arquivo} linha ${ordem + 1}: ${erros.join('; ')}`);
      entradas.push(e);
    });
  }
  return { entradas, excluidos, avisos };
}

export function migrarLegado(raizEstudio: string): ResultadoMigracao {
  const { arquivos, ausentes } = lerLegado(raizEstudio);
  const { entradas, excluidos, avisos } = migrarTabelas(arquivos);
  return { entradas, excluidos, avisos, arquivosLidos: arquivos.map(a => a.arquivo), arquivosAusentes: ausentes };
}

/** Volta: reconstrói as tabelas originais a partir das entradas migradas (a prova de que nada se perdeu). */
export function exportarLegado(entradas: EntradaBiblioteca[]): ArquivoLegado[] {
  const porArquivo = new Map<string, EntradaBiblioteca[]>();
  for (const e of entradas) if (e.legado) porArquivo.set(e.legado.arquivo, [...(porArquivo.get(e.legado.arquivo) ?? []), e]);
  return [...porArquivo].map(([arquivo, es]) => {
    const f = fontesLegado.find(x => x.arquivo === arquivo)!;
    const ordenadas = [...es].sort((x, y) => x.legado!.ordem - y.legado!.ordem);
    const colunas = Object.keys(ordenadas[0]!.legado!.campos);
    return { arquivo, formato: f.formato, colunas, linhas: ordenadas.map(e => colunas.map(c => e.legado!.campos[c] ?? '')) };
  });
}

/**
 * Grava o catálogo migrado em `saida` (JSON). Recusa gravar dentro da pasta de origem: o legado só é lido. A migração
 * real no TARS-BRAIN é a OCE-76.
 */
export function gravarMigracao(raizEstudio: string, saida: string): ResultadoMigracao {
  const r = migrarLegado(raizEstudio);
  const rel = relative(resolve(raizEstudio), resolve(saida));
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) throw new ErroLegado('A saída não pode ficar dentro da pasta do legado.');
  mkdirSync(dirname(resolve(saida)), { recursive: true });
  writeFileSync(saida, JSON.stringify({ contract: contratoBiblioteca, schema_version: versaoSchemaBiblioteca, entradas: r.entradas }, null, 2) + '\n');
  return r;
}


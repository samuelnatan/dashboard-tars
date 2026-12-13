import {
  contratoBiblioteca, estadosBiblioteca, formatosBiblioteca, tiposBiblioteca, versaoSchemaBiblioteca,
  type EntradaBiblioteca,
} from '../../../../shared/morph-biblioteca.js';

const compat = ['sim', 'nao', 'desconhecida'];
const eObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const eTexto = (v: unknown): v is string => typeof v === 'string';
const absoluto = /^(?:[a-zA-Z]:[\\/]|[\\/]{1,2}[^\\/]|~)/;
/** Ponteiro que sai da raiz da fonte: segmento `..` em qualquer separador. */
export const escapaDaRaiz = (c: string): boolean => c.split(/[\\/]+/).includes('..');

/** Esquema da entrada em JSON Schema (documentação e conferência externa). A validação em código é `validarEntrada`. */
export const esquemaBiblioteca = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'EntradaBiblioteca',
  type: 'object',
  required: ['contract', 'schema_version', 'id', 'aliases', 'tipo', 'nome', 'familia', 'componentes', 'engine', 'parametros', 'compatibilidade', 'versao', 'formato', 'amostras', 'proveniencia', 'licenca', 'estado', 'motivoEstado', 'evidencia', 'disponibilidade', 'motivoIndisponibilidade', 'legado'],
  properties: {
    contract: { const: contratoBiblioteca }, schema_version: { const: versaoSchemaBiblioteca },
    id: { type: 'string', pattern: '^[a-z_]+:.+' }, aliases: { type: 'array', items: { type: 'string' } }, tipo: { enum: [...tiposBiblioteca] },
    nome: { type: 'string', minLength: 1 }, familia: { type: 'string' }, componentes: { type: 'array', items: { type: 'string' } },
    engine: { type: 'string' }, parametros: { type: 'object' },
    compatibilidade: { type: 'object', required: [...formatosBiblioteca], properties: Object.fromEntries(formatosBiblioteca.map(f => [f, { enum: compat }])) },
    versao: { type: 'string', minLength: 1 }, formato: { type: 'string', minLength: 1 },
    amostras: { type: 'array', items: { type: 'object', required: ['tipo', 'ref'] } },
    proveniencia: { type: 'object', required: ['origem', 'fonte', 'caminho'] },
    licenca: { type: 'object', required: ['texto', 'categoria'] },
    estado: { enum: [...estadosBiblioteca] }, motivoEstado: { type: ['string', 'null'] },
    evidencia: { enum: ['nenhuma', 'estrutural'] }, disponibilidade: { enum: ['disponivel', 'indisponivel'] },
    motivoIndisponibilidade: { type: ['string', 'null'] }, legado: { type: ['object', 'null'] },
  },
} as const;

/** Devolve a lista de problemas; vazia = entrada válida. */
export function validarEntrada(x: unknown): string[] {
  const p: string[] = [];
  if (!eObjeto(x)) return ['a entrada não é um objeto'];
  if (x.contract !== contratoBiblioteca) p.push('contract inválido');
  if (x.schema_version !== versaoSchemaBiblioteca) p.push('schema_version inválido');
  if (!eTexto(x.id) || !/^[a-z_]+:.+/.test(x.id)) p.push('id deve ser <tipo>:<identificador>');
  if (!tiposBiblioteca.includes(x.tipo as never)) p.push('tipo inválido');
  else if (eTexto(x.id) && !x.id.startsWith(`${x.tipo}:`)) p.push('o id não começa pelo tipo');
  if (!Array.isArray(x.aliases) || x.aliases.some(a => !eTexto(a))) p.push('aliases deve ser lista de textos');
  for (const c of ['nome', 'versao', 'formato'] as const) if (!eTexto(x[c]) || !x[c]) p.push(`${c} obrigatório`);
  for (const c of ['familia', 'engine'] as const) if (!eTexto(x[c])) p.push(`${c} deve ser texto`);
  if (!Array.isArray(x.componentes) || x.componentes.some(c => !eTexto(c))) p.push('componentes deve ser lista de textos');
  if (!eObjeto(x.parametros)) p.push('parametros deve ser objeto');
  if (!eObjeto(x.compatibilidade) || formatosBiblioteca.some(f => !compat.includes((x.compatibilidade as Record<string, unknown>)[f] as string))) p.push('compatibilidade exige 16:9 e 9:16 (sim, nao ou desconhecida)');
  if (!Array.isArray(x.amostras) || x.amostras.some(a => !eObjeto(a) || !eTexto(a.ref) || !eTexto(a.tipo))) p.push('amostras inválidas');
  else if ((x.amostras as { ref: string }[]).some(a => absoluto.test(a.ref))) p.push('amostra com caminho absoluto');
  else if ((x.amostras as { ref: string }[]).some(a => escapaDaRaiz(a.ref))) p.push('amostra com caminho que sai da raiz (..)');
  const pr = x.proveniencia;
  if (!eObjeto(pr) || !eTexto(pr.origem) || !eTexto(pr.caminho) || !['motor-morph/motion_pacotes', 'legado', 'studio-lab'].includes(pr.fonte as string)) p.push('proveniencia inválida');
  else if (absoluto.test(pr.caminho)) p.push('proveniencia com caminho absoluto');
  else if (escapaDaRaiz(pr.caminho)) p.push('proveniencia com caminho que sai da raiz (..)');
  const l = x.licenca;
  if (!eObjeto(l) || !eTexto(l.texto) || !['permissiva', 'propria', 'desconhecida'].includes(l.categoria as string)) p.push('licenca inválida');
  if (!estadosBiblioteca.includes(x.estado as never)) p.push('estado inválido');
  if (x.motivoEstado !== null && !eTexto(x.motivoEstado)) p.push('motivoEstado inválido');
  if (!['nenhuma', 'estrutural'].includes(x.evidencia as string)) p.push('evidencia inválida');
  if (!['disponivel', 'indisponivel'].includes(x.disponibilidade as string)) p.push('disponibilidade inválida');
  else if (x.disponibilidade === 'indisponivel' && !eTexto(x.motivoIndisponibilidade)) p.push('item indisponível exige motivoIndisponibilidade');
  else if (x.disponibilidade === 'indisponivel' && x.estado === 'funcional') p.push('item indisponível não pode ser funcional');
  if (x.legado !== null && !(eObjeto(x.legado) && eTexto(x.legado.arquivo) && typeof x.legado.ordem === 'number' && eObjeto(x.legado.campos))) p.push('legado inválido');
  return p;
}

export function entradaValida(x: unknown): x is EntradaBiblioteca { return validarEntrada(x).length === 0; }

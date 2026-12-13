import { createHash } from 'node:crypto';
import { etapasDna, secoesDna, type CampoUsado, type DnaCompilado, type EtapaDna, type ParametroCompilado, type SecaoDna, type SecoesDna, type TrechoDePrompt, type ValorParametro } from '../../../shared/morph-dna.js';

const TITULOS: Record<SecaoDna, string> = {
  marca: 'Marca', identidade_editorial: 'Identidade editorial', publico: 'Público', tom: 'Tom', estruturas_narrativas: 'Estruturas narrativas',
  ganchos: 'Ganchos', retencao: 'Retenção', identidade_vocal: 'Identidade vocal', direcao_de_arte: 'Direção de arte', estilos_visuais: 'Estilos visuais',
  tipografia: 'Tipografia', cores: 'Cores', composicao: 'Composição', motion: 'Motion', transicoes: 'Transições', sound_design: 'Sound design',
  componentes: 'Componentes reutilizáveis', regras_de_publicacao: 'Regras de publicação', estrategia_comercial: 'Estratégia comercial',
  workflow: 'Workflow', aprendizados: 'Aprendizados',
};

export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor).sort().map(k => `${JSON.stringify(k)}:${canonico((valor as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}
export const sha256 = (texto: string): string => createHash('sha256').update(texto).digest('hex');
export const hashDoDna = (secoes: SecoesDna): string => sha256(canonico(secoes));

export function etapaDnaValida(valor: string): valor is EtapaDna {
  return Object.hasOwn(etapasDna, valor);
}

/**
 * Compilador de DNA por etapa: transforma as seções que a etapa consome em parâmetros (cada um com a fonte) e em trechos de prompt.
 * É puro: a mesma entrada dá a mesma saída, e `campos` responde "quais campos alimentaram este passo".
 */
export function compilarDna(secoes: SecoesDna, etapa: EtapaDna, versao: number): DnaCompilado {
  const parametros: Record<string, ParametroCompilado> = {};
  const trechos: TrechoDePrompt[] = [];
  const campos: CampoUsado[] = [];
  const secoesVazias: SecaoDna[] = [];
  for (const secao of etapasDna[etapa] as readonly SecaoDna[]) {
    const c = secoes[secao];
    const linhas: string[] = [];
    const usados: string[] = [];
    if (c?.texto) { linhas.push(c.texto); usados.push(`${secao}.texto`); campos.push({ caminho: `${secao}.texto`, secao, tipo: 'texto' }); }
    if (c?.regras?.length) {
      linhas.push(...c.regras.map(r => `- ${r}`));
      usados.push(`${secao}.regras`); campos.push({ caminho: `${secao}.regras`, secao, tipo: 'regras' });
    }
    for (const [chave, valor] of Object.entries(c?.parametros ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
      const caminho = `${secao}.parametros.${chave}`;
      parametros[`${secao}.${chave}`] = { valor, fonte: caminho };
      campos.push({ caminho, secao, tipo: 'parametro' });
      usados.push(caminho);
    }
    if (!usados.length) { secoesVazias.push(secao); continue; }
    if (c?.texto || c?.regras?.length) trechos.push({ secao, titulo: TITULOS[secao], texto: linhas.join('\n'), campos: usados.filter(u => !u.includes('.parametros.')) });
  }
  const prompt = trechos.map(t => `## ${t.titulo}\n${t.texto}`).join('\n\n');
  return { etapa, dnaVersao: versao, dnaHash: hashDoDna(secoes), parametros, trechos, prompt, campos, secoesVazias };
}

const TIPOS_PARAMETRO = ['string', 'number', 'boolean'];
export function valorDeParametroValido(v: unknown): v is ValorParametro {
  if (Array.isArray(v)) return v.length <= 50 && v.every(x => typeof x === 'string' && x.length <= 300);
  return TIPOS_PARAMETRO.includes(typeof v) && (typeof v !== 'string' || v.length <= 1000) && (typeof v !== 'number' || Number.isFinite(v));
}

/** Caminhos de campo que diferem entre dois DNAs (para resumo de mudança e auditoria). */
export function camposAlterados(antes: SecoesDna, depois: SecoesDna): string[] {
  const saida: string[] = [];
  for (const s of secoesDna) {
    const a = antes[s] ?? {}, b = depois[s] ?? {};
    if (canonico(a.texto ?? null) !== canonico(b.texto ?? null)) saida.push(`${s}.texto`);
    if (canonico(a.regras ?? null) !== canonico(b.regras ?? null)) saida.push(`${s}.regras`);
    const chaves = new Set([...Object.keys(a.parametros ?? {}), ...Object.keys(b.parametros ?? {})]);
    for (const k of [...chaves].sort()) if (canonico(a.parametros?.[k] ?? null) !== canonico(b.parametros?.[k] ?? null)) saida.push(`${s}.parametros.${k}`);
  }
  return saida;
}

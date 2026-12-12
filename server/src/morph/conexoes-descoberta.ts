import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Descoberta de provedores, modelos e níveis de esforço (OCE-55). Só lê o que o CLI expõe sem login e sem cobrança:
 * `--help`, `login status`, `auth status` e listas de modelos. Nenhum modelo ou nível é constante do MORPH.
 * O registro de provedores é o ponto de extensão do Standalone Mode (OCE-54): ele registra os seus CLIs aqui.
 */
export interface ModeloDescoberto {
  id: string;
  nome: string;
  /** Níveis de esforço aceitos por este modelo (vazio = o provedor não informa por modelo; vale `Descoberta.esforcos`). */
  esforcos: string[];
  /** `catalogo`: lista real do provedor; `alias-ajuda`: alias citado no `--help` do CLI (exemplo, não lista completa). */
  origem: 'catalogo' | 'alias-ajuda';
  /** Modelo que o provedor marca como oculto/legado. */
  oculto: boolean;
}

export interface Descoberta {
  disponivel: boolean;
  /** `null` quando o CLI não informa sem abrir login. */
  autenticado: boolean | null;
  versao: string | null;
  modelos: ModeloDescoberto[];
  esforcos: string[];
  aviso: string | null;
}

export interface ProvedorConexao {
  id: string;
  nome: string;
  /** Como o uso é cobrado: assinatura do CLI. Nada aqui presume crédito de API. */
  cobranca: 'assinatura';
  descobrir(executar: Executor): Promise<Descoberta>;
}

export type Executor = (comando: string, args: string[]) => Promise<{ codigo: number; saida: string }>;

export const executorReal: Executor = async (comando, args) => {
  try {
    const { stdout, stderr } = await promisify(execFile)(comando, args, { timeout: 30000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    return { codigo: 0, saida: `${stdout}${stderr}` };
  } catch (e) {
    const erro = e as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string };
    if (erro.code === 'ENOENT') return { codigo: 127, saida: '' };
    return { codigo: typeof erro.code === 'number' ? erro.code : 1, saida: `${erro.stdout ?? ''}${erro.stderr ?? ''}` };
  }
};

const vazia = (aviso: string): Descoberta => ({ disponivel: false, autenticado: null, versao: null, modelos: [], esforcos: [], aviso });

/** "(low, medium, high)" ou "(none|low|medium)" logo depois de `--effort`. */
export function esforcosDaAjuda(ajuda: string): string[] {
  const m = /--effort[\s\S]{0,200}?\(([a-z]+(?:\s*[,|]\s*[a-z]+)+)\)/.exec(ajuda);
  return m ? m[1]!.split(/[,|]/).map(s => s.trim()).filter(Boolean) : [];
}

/** Aliases entre aspas na descrição de `--model` ("'opus', or 'sonnet'"). */
export function aliasesDaAjuda(ajuda: string): string[] {
  const m = /--model\s+<model>([\s\S]{0,400}?)(?:\n\s+-[a-z-]|\n\s*\n)/.exec(ajuda);
  if (!m) return [];
  return [...new Set([...m[1]!.matchAll(/'([a-z][a-z0-9.-]*)'/g)].map(x => x[1]!))].filter(a => !/^(e|g)$/.test(a));
}

export const claude: ProvedorConexao = {
  id: 'claude', nome: 'Claude Code', cobranca: 'assinatura',
  async descobrir(executar) {
    const v = await executar('claude', ['--version']);
    if (v.codigo === 127) return vazia('Claude Code não encontrado no PATH.');
    const ajuda = (await executar('claude', ['--help'])).saida;
    const esforcos = esforcosDaAjuda(ajuda);
    const modelos: ModeloDescoberto[] = aliasesDaAjuda(ajuda).map(a => ({ id: a, nome: a, esforcos, origem: 'alias-ajuda', oculto: false }));
    let autenticado: boolean | null = null;
    const st = await executar('claude', ['auth', 'status']);
    try { autenticado = Boolean((JSON.parse(st.saida) as { loggedIn?: unknown }).loggedIn); } catch { /* formato não reconhecido */ }
    return {
      disponivel: true, autenticado, versao: /^\s*([\d.]+)/.exec(v.saida)?.[1] ?? null, modelos, esforcos,
      aviso: 'O Claude Code não lista modelos sem API: só os aliases citados na ajuda do CLI são conhecidos. Nomes completos exigem chave de API (não usada aqui).',
    };
  },
};

export const codex: ProvedorConexao = {
  id: 'codex', nome: 'Codex', cobranca: 'assinatura',
  async descobrir(executar) {
    const v = await executar('codex', ['--version']);
    if (v.codigo === 127) return vazia('Codex não encontrado no PATH.');
    let autenticado: boolean | null = null;
    const st = await executar('codex', ['login', 'status']);
    if (st.codigo === 0) autenticado = /logged in/i.test(st.saida) && !/not logged/i.test(st.saida);
    const cat = await executar('codex', ['debug', 'models']);
    const modelos: ModeloDescoberto[] = [];
    try {
      const j = JSON.parse(cat.saida) as { models?: { slug?: string; display_name?: string; visibility?: string; supported_reasoning_levels?: { effort?: string }[] }[] };
      for (const m of j.models ?? []) {
        if (!m.slug) continue;
        modelos.push({
          id: m.slug, nome: m.display_name ?? m.slug, origem: 'catalogo', oculto: m.visibility !== undefined && m.visibility !== 'list',
          esforcos: (m.supported_reasoning_levels ?? []).map(l => l.effort).filter((e): e is string => typeof e === 'string'),
        });
      }
    } catch { /* catálogo ilegível: lista vazia e aviso abaixo */ }
    const esforcos = [...new Set(modelos.flatMap(m => m.esforcos))];
    return {
      disponivel: true, autenticado, versao: /([\d.]+)\s*$/.exec(v.saida.trim())?.[1] ?? null, modelos, esforcos,
      aviso: modelos.length ? null : 'O catálogo de modelos do Codex não pôde ser lido.',
    };
  },
};

export const antigravity: ProvedorConexao = {
  id: 'antigravity', nome: 'Antigravity', cobranca: 'assinatura',
  async descobrir(executar) {
    const ajuda = await executar('agy', ['--help']);
    if (ajuda.codigo === 127) return vazia('Antigravity (agy) não encontrado no PATH.');
    const lista = await executar('agy', ['models']);
    const modelos: ModeloDescoberto[] = lista.saida.split(/\r?\n/).map(l => l.split('\t')).filter(p => p.length >= 2 && /^[a-z0-9][\w.-]*$/i.test(p[0]!.trim()))
      .map(p => ({ id: p[0]!.trim(), nome: p[1]!.trim(), esforcos: [], origem: 'catalogo' as const, oculto: false }));
    const esforcos = esforcosDaAjuda(ajuda.saida);
    return {
      disponivel: true, autenticado: modelos.length ? true : null, versao: null, modelos, esforcos,
      aviso: modelos.length ? null : 'A lista de modelos do Antigravity não pôde ser lida (talvez sem login; o MORPH não faz login aqui).',
    };
  },
};

export function provedoresReais(): ProvedorConexao[] { return [claude, codex, antigravity]; }

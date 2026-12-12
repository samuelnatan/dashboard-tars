import { readdir, readFile, stat, lstat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { CaminhoInseguro, normalizarRelativo, resolverSeguro, sha256Arquivo } from './arquivos-seguranca.js';

/**
 * Estrutura canônica de arquivos e manifestos do MORPH (OCE-60). Somente leitura: o TARS-BRAIN é a fonte de verdade
 * do conteúdo e esta camada nunca grava nele (a migração real é a OCE-76).
 * "Versão corrente" vem do manifesto (`active_version.id`), nunca da data de modificação.
 */
export const rotasArquivos = {
  canais: '/api/morph/arquivos/canais',
} as const;

export type ClasseCaminho = 'entregavel' | 'evidencia' | 'canal' | 'fora';
export type PapelCaminho = 'DOCS' | 'CAPA' | 'RENDER' | '_WORK' | '_backup' | 'canal' | 'outro';

/** Pastas canônicas do episódio e a classe de cada uma: entregáveis ficam separados de evidência técnica. */
export const pastasCanonicas: Record<string, ClasseCaminho> = {
  DOCS: 'entregavel', CAPA: 'entregavel', RENDER: 'entregavel', _WORK: 'evidencia', _backup: 'evidencia',
};

export interface Problema { nivel: 'erro' | 'aviso'; codigo: string; caminho?: string; mensagem: string }
export interface EntradaCaminho { papel: string; caminho: string; classe: ClasseCaminho; pasta: PapelCaminho }
export interface AtivoReferenciado { id: string; sha256: string; caminho: string | null }

export interface EpisodioNormalizado {
  schema: 'legado-v1' | 'morph-episodio-v2';
  canal: string;
  episodio: string;
  titulo: string;
  pasta: string;
  aliases: string[];
  versaoAtiva: { id: string; revisao: string | null; caminho: string } | null;
  caminhos: EntradaCaminho[];
  ativos: AtivoReferenciado[];
  motor: { projeto: string; caminho: string | null } | null;
}

export class ArquivosErro extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const SHA = /^[A-Fa-f0-9]{64}$/;

function objeto(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
}
const texto = (v: unknown): string | null => typeof v === 'string' && v ? v : null;

async function lerJson(raiz: string, rel: string): Promise<unknown> {
  const caminho = await resolverSeguro(raiz, rel);
  return JSON.parse((await readFile(caminho, 'utf8')).replace(/^﻿/, ''));
}

export function blobDeHash(sha: string): string {
  const h = sha.toLowerCase();
  return `_ASSETS/sha256/${h.slice(0, 2)}/${h}`;
}

export class Arquivos {
  /** `raizBrain` é lida a cada chamada para acompanhar BRAIN_ROOT. */
  constructor(private readonly raizBrain: () => string) {}

  private raizCanais(): string {
    const raiz = this.raizBrain();
    if (!raiz) throw new ArquivosErro(503, 'TARS-BRAIN sem caminho configurado.');
    return join(raiz, '02-projetos', 'CANAIS');
  }

  async canais(): Promise<{ id: string; nome: string; pasta: string }[]> {
    const base = this.raizCanais();
    let nomes: string[];
    try { nomes = await readdir(base); } catch { throw new ArquivosErro(503, 'TARS-BRAIN indisponível.'); }
    const achados: { id: string; nome: string; pasta: string }[] = [];
    for (const pasta of nomes.sort()) {
      try {
        if ((await lstat(join(base, pasta))).isSymbolicLink()) continue;
        const dna = objeto(await lerJson(join(base, pasta), 'canal/canal-dna.json').catch(() => lerJson(join(base, pasta), 'canal/canal.json')));
        const id = texto(dna?.channel_id);
        if (id && ID.test(id)) achados.push({ id, nome: texto(dna?.name) ?? texto(dna?.nome) ?? id, pasta });
      } catch { /* pasta sem DNA: não é canal */ }
    }
    return achados;
  }

  private async pastaDoCanal(canal: string): Promise<string> {
    const achado = (await this.canais()).find(c => c.id === canal);
    if (!achado) throw new ArquivosErro(404, 'Canal indisponível.');
    return join(this.raizCanais(), achado.pasta);
  }

  /** Lista os episódios por ID. Pastas legadas e canônicas com o mesmo ID viram uma entrada (sem duplicar). */
  async episodios(canal: string): Promise<{ episodios: EpisodioNormalizado[]; problemas: Problema[] }> {
    const raiz = await this.pastaDoCanal(canal);
    const problemas: Problema[] = [];
    const lidos: EpisodioNormalizado[] = [];
    let pastas: string[] = [];
    try { pastas = await readdir(join(raiz, 'episodios')); } catch { /* canal sem episódios */ }
    for (const pasta of pastas.sort()) {
      const rel = `episodios/${pasta}`;
      try {
        if ((await lstat(join(raiz, rel))).isSymbolicLink()) {
          problemas.push({ nivel: 'erro', codigo: 'CAMINHO_INSEGURO', caminho: rel, mensagem: 'Pasta de episódio é link simbólico e foi ignorada.' });
          continue;
        }
        await stat(join(raiz, rel, 'episodio.json'));
      } catch { continue; }
      try { lidos.push(await this.normalizar(raiz, canal, rel)); } catch (erro) {
        problemas.push({ nivel: 'erro', codigo: erro instanceof CaminhoInseguro ? 'CAMINHO_INSEGURO' : 'MANIFESTO_INVALIDO', caminho: `${rel}/episodio.json`, mensagem: erro instanceof Error ? erro.message : 'Manifesto inválido.' });
      }
    }
    return { episodios: this.unir(lidos, problemas), problemas };
  }

  /** Mesmo ID em mais de uma pasta: só se une quando o manifesto canônico declara a pasta legada em `legacy_paths`. Nunca por data. */
  private unir(lidos: EpisodioNormalizado[], problemas: Problema[]): EpisodioNormalizado[] {
    const porId = new Map<string, EpisodioNormalizado[]>();
    for (const e of lidos) porId.set(e.episodio, [...(porId.get(e.episodio) ?? []), e]);
    const saida: EpisodioNormalizado[] = [];
    for (const [id, grupo] of porId) {
      if (grupo.length === 1) { saida.push(grupo[0]!); continue; }
      const canonicos = grupo.filter(e => e.schema === 'morph-episodio-v2');
      const principal = canonicos[0];
      const outros = grupo.filter(e => e !== principal);
      if (canonicos.length === 1 && principal && outros.every(o => principal.aliases.includes(o.pasta))) saida.push(principal);
      else {
        problemas.push({ nivel: 'erro', codigo: 'ID_DUPLICADO', mensagem: `O episódio ${id} existe em ${grupo.map(e => e.pasta).join(' e ')} sem declaração de legacy_paths; nenhuma é escolhida por data.` });
        saida.push(...grupo);
      }
    }
    return saida.sort((a, b) => a.episodio.localeCompare(b.episodio) || a.pasta.localeCompare(b.pasta));
  }

  async episodio(canal: string, id: string): Promise<EpisodioNormalizado> {
    const { episodios } = await this.episodios(canal);
    const achados = episodios.filter(e => e.episodio === id);
    if (!achados.length) throw new ArquivosErro(404, 'Episódio indisponível.');
    if (achados.length > 1) throw new ArquivosErro(409, 'ID de episódio duplicado: resolva com legacy_paths no manifesto canônico.');
    return achados[0]!;
  }

  private async normalizar(raiz: string, canal: string, pasta: string): Promise<EpisodioNormalizado> {
    const m = objeto(await lerJson(raiz, `${pasta}/episodio.json`));
    if (!m) throw new Error('episodio.json não é um objeto.');
    const id = texto(m.episode_id);
    if (!id || !ID.test(id)) throw new Error('episode_id ausente ou inválido.');
    if (texto(m.channel_id) !== canal) throw new Error('channel_id do manifesto difere do canal.');
    const canonico = m.contract === 'morph-episodio' && m.schema_version === 2;
    const caminhos: EntradaCaminho[] = [];
    const ver = objeto(m.active_version);
    const add = (papel: string, valor: unknown): void => {
      if (valor === null || valor === undefined) return;
      caminhos.push(classificar(papel, normalizarRelativo(valor), pasta));
    };
    const docs = objeto(m.docs);
    if (docs) for (const [k, v] of Object.entries(docs)) add(`docs.${k}`, v);
    const capa = objeto(m.cover);
    if (capa) {
      add('cover.final', capa.final);
      if (Array.isArray(capa.candidates)) capa.candidates.forEach((c, i) => add(`cover.candidates[${i}]`, objeto(c)?.path));
    }
    const render = objeto(m.render);
    if (render) {
      add('render.master', objeto(render.master)?.path);
      if (Array.isArray(render.previews)) render.previews.forEach((p, i) => add(`render.previews[${i}]`, objeto(p)?.path));
      add('render.contact_sheet', objeto(render.contact_sheet)?.path);
    }
    add('asset_catalog', m.asset_catalog_path);
    add('copy_index', m.copy_index_path);
    const versaoAtiva = ver && texto(ver.id) && texto(ver.path)
      ? { id: texto(ver.id)!, revisao: texto(ver.revision), caminho: normalizarRelativo(ver.path) } : null;
    if (versaoAtiva) add('active_version', versaoAtiva.caminho);
    const motorBruto = objeto(m.motor);
    const motor = motorBruto && texto(motorBruto.project_id)
      ? { projeto: texto(motorBruto.project_id)!, caminho: motorBruto.path ? normalizarRelativo(motorBruto.path) : null } : null;
    if (motor?.caminho) add('motor.projeto', motor.caminho);
    const aliases = Array.isArray(m.legacy_paths) ? m.legacy_paths.filter((p): p is string => typeof p === 'string').map(normalizarRelativo) : [];
    const ativos: AtivoReferenciado[] = [];
    if (versaoAtiva) {
      try {
        const v = objeto(await lerJson(raiz, versaoAtiva.caminho));
        if (Array.isArray(v?.selected_assets)) {
          for (const a of v.selected_assets) {
            const o = objeto(a);
            const aid = texto(o?.asset_id) ?? texto(o?.id);
            const sha = texto(o?.sha256);
            if (!aid || !sha) continue;
            ativos.push({ id: aid, sha256: sha.toLowerCase(), caminho: o?.path ? normalizarRelativo(o.path) : null });
          }
        }
        if (Array.isArray(v?.legacy_edit_paths)) for (const p of v.legacy_edit_paths) add('legacy_edit', p);
      } catch { /* a validação relata a versão ilegível */ }
    }
    for (const a of ativos) if (a.caminho) caminhos.push(classificar(`ativo.${a.id}`, a.caminho, pasta));
    return {
      schema: canonico ? 'morph-episodio-v2' : 'legado-v1', canal, episodio: id, titulo: texto(m.title) ?? id, pasta,
      aliases, versaoAtiva, caminhos, ativos, motor,
    };
  }

  /** Validador de estrutura: existência, segurança de paths, hashes de ativos e coerência de IDs. `hashes` verifica o conteúdo. */
  async validar(canal: string, id: string, opcoes: { hashes?: boolean } = {}): Promise<{ episodio: string; pasta: string; ok: boolean; problemas: Problema[] }> {
    const raiz = await this.pastaDoCanal(canal);
    const ep = await this.episodio(canal, id);
    const problemas: Problema[] = [];
    for (const nome of Object.keys(pastasCanonicas)) {
      if (nome === '_backup') continue;
      try { if (!(await stat(await resolverSeguro(raiz, `${ep.pasta}/${nome}`))).isDirectory()) throw new Error(); } catch {
        problemas.push({ nivel: 'aviso', codigo: 'ESTRUTURA_AUSENTE', caminho: `${ep.pasta}/${nome}`, mensagem: `Pasta canônica ${nome} ausente.` });
      }
    }
    for (const c of ep.caminhos) {
      try { await resolverSeguro(raiz, c.caminho); } catch (erro) {
        problemas.push(erro instanceof CaminhoInseguro
          ? { nivel: 'erro', codigo: 'CAMINHO_INSEGURO', caminho: c.caminho, mensagem: `${c.papel}: ${erro.message}` }
          : { nivel: 'erro', codigo: 'ARQUIVO_AUSENTE', caminho: c.caminho, mensagem: `${c.papel}: arquivo referenciado não existe.` });
      }
    }
    if (!ep.versaoAtiva) problemas.push({ nivel: 'erro', codigo: 'VERSAO_AUSENTE', mensagem: 'O manifesto não define active_version com id e path.' });
    else {
      try {
        const v = objeto(await lerJson(raiz, ep.versaoAtiva.caminho));
        if (texto(v?.episode_id) !== ep.episodio) problemas.push({ nivel: 'erro', codigo: 'ID_INCONSISTENTE', caminho: ep.versaoAtiva.caminho, mensagem: 'episode_id da versão difere do manifesto.' });
        if (texto(v?.version) !== ep.versaoAtiva.id) problemas.push({ nivel: 'erro', codigo: 'ID_INCONSISTENTE', caminho: ep.versaoAtiva.caminho, mensagem: 'version do arquivo difere de active_version.id.' });
      } catch { /* já relatado como ARQUIVO_AUSENTE ou CAMINHO_INSEGURO */ }
    }
    for (const a of ep.ativos) {
      if (!SHA.test(a.sha256)) { problemas.push({ nivel: 'erro', codigo: 'HASH_INVALIDO', mensagem: `Ativo ${a.id} com sha256 inválido.` }); continue; }
      const alvo = a.caminho ?? blobDeHash(a.sha256);
      try {
        const real = await resolverSeguro(raiz, alvo);
        if (opcoes.hashes && (await sha256Arquivo(real)) !== a.sha256) problemas.push({ nivel: 'erro', codigo: 'HASH_DIVERGENTE', caminho: alvo, mensagem: `Ativo ${a.id} não confere com o sha256 do manifesto.` });
      } catch {
        if (!a.caminho) problemas.push({ nivel: 'erro', codigo: 'ARQUIVO_AUSENTE', caminho: alvo, mensagem: `Ativo ${a.id} não encontrado no armazenamento por hash.` });
        // com caminho explícito, ausência ou path inseguro já foi relatado na checagem das referências
      }
    }
    if (ep.motor?.caminho) {
      try {
        const p = objeto(await lerJson(raiz, ep.motor.caminho));
        const pid = texto(p?.id) ?? texto(p?.project_id);
        if (pid !== ep.motor.projeto) problemas.push({ nivel: 'erro', codigo: 'MOTOR_DIVERGENTE', caminho: ep.motor.caminho, mensagem: 'O projeto.json do motor tem outro id que o manifesto do episódio.' });
        const pe = texto(p?.episode_id);
        if (pe && pe !== ep.episodio) problemas.push({ nivel: 'erro', codigo: 'MOTOR_DIVERGENTE', caminho: ep.motor.caminho, mensagem: 'O projeto.json aponta para outro episódio.' });
      } catch { /* ausência já relatada */ }
    }
    return { episodio: ep.episodio, pasta: ep.pasta, ok: !problemas.some(p => p.nivel === 'erro'), problemas };
  }

  /**
   * Plano de migração (dry-run, nunca grava): mapa origem→destino de todos os arquivos regulares da pasta do episódio,
   * verificação de dependências do manifesto e rollback (o mapa inverso). Links simbólicos são listados e não migram.
   */
  async planoMigracao(canal: string, id: string, destinoBruto: unknown, opcoes: { hashes?: boolean } = {}) {
    const raiz = await this.pastaDoCanal(canal);
    const ep = await this.episodio(canal, id);
    let destino: string;
    try { destino = normalizarRelativo(destinoBruto); } catch (e) { throw new ArquivosErro(400, e instanceof Error ? e.message : 'Destino inválido.'); }
    if (!destino.startsWith('episodios/') || destino === ep.pasta || destino.startsWith(ep.pasta + '/') || ep.pasta.startsWith(destino + '/')) {
      throw new ArquivosErro(400, 'O destino deve ser uma pasta nova em episodios/, fora da origem.');
    }
    try { await resolverSeguro(raiz, destino, { existir: false }); } catch { throw new ArquivosErro(400, 'Destino fora da raiz do canal.'); }
    const mapa: { origem: string; destino: string; classe: ClasseCaminho; bytes: number; sha256: string | null }[] = [];
    const links: string[] = [];
    const limite = 20000;
    let truncado = false;
    const percorrer = async (rel: string): Promise<void> => {
      for (const nome of (await readdir(join(raiz, rel))).sort()) {
        const origem = `${rel}/${nome}`;
        const info = await lstat(join(raiz, origem));
        if (info.isSymbolicLink()) { links.push(origem); continue; }
        if (info.isDirectory()) { await percorrer(origem); continue; }
        if (!info.isFile()) continue;
        if (mapa.length >= limite) { truncado = true; return; }
        const resto = origem.slice(ep.pasta.length + 1);
        const topo = resto.split('/')[0]!;
        mapa.push({
          origem, destino: `${destino}/${resto}`, classe: resto.includes('/') ? pastasCanonicas[topo] ?? 'fora' : 'fora', bytes: info.size,
          sha256: opcoes.hashes ? await sha256Arquivo(join(raiz, origem)) : null,
        });
      }
    };
    await percorrer(ep.pasta);
    const noMapa = new Set(mapa.map(m => m.origem));
    const dependencias: { caminho: string; papel: string; situacao: 'no-mapa' | 'fora-da-pasta' | 'ausente' }[] = [];
    for (const c of ep.caminhos) {
      let situacao: 'no-mapa' | 'fora-da-pasta' | 'ausente';
      if (noMapa.has(c.caminho)) situacao = 'no-mapa';
      else { try { await resolverSeguro(raiz, c.caminho); situacao = c.caminho.startsWith(ep.pasta + '/') ? 'ausente' : 'fora-da-pasta'; } catch { situacao = 'ausente'; } }
      dependencias.push({ caminho: c.caminho, papel: c.papel, situacao });
    }
    let destinoOcupado = false;
    try { await stat(join(raiz, destino)); destinoOcupado = true; } catch { /* livre */ }
    return {
      episodio: ep.episodio, origem: ep.pasta, destino, somenteLeitura: true, truncado,
      mapa, linksIgnorados: links, dependencias,
      dependenciasOk: dependencias.every(d => d.situacao !== 'ausente') && !truncado,
      destinoOcupado,
      rollback: mapa.map(m => ({ origem: m.destino, destino: m.origem })),
      verificacao: 'Antes de aplicar: recalcular sha256 da origem; depois de copiar: sha256 do destino deve igualar; só então remover a origem. Rollback restaura pelo mapa inverso.',
    };
  }
}

function classificar(papel: string, caminho: string, pasta: string): EntradaCaminho {
  if (caminho.startsWith(pasta + '/')) {
    const topo = caminho.slice(pasta.length + 1).split('/')[0]!;
    const classe = pastasCanonicas[topo];
    return { papel, caminho, classe: classe ?? 'fora', pasta: classe ? topo as PapelCaminho : 'outro' };
  }
  return { papel, caminho, classe: 'canal', pasta: posix.dirname(caminho) === '.' ? 'canal' : 'canal' };
}

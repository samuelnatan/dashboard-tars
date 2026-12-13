import { open, stat } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { DecisaoReviewEsteira, EntradaReview, LinkRevisao, PreviaManifesto, SituacaoEntrada } from '../../../shared/morph-review.js';
import type { Arquivos } from './arquivos.js';
import { CaminhoInseguro, normalizarRelativo, resolverSeguro, sha256Arquivo } from './arquivos-seguranca.js';
import type { Memoria } from './memoria.js';
import { RevisoesErro, type Revisoes } from './revisoes.js';

const SHA = /^[a-f0-9]{64}$/;
const ETAPA = /^[a-z][a-z0-9_]{0,39}$/;
const REGISTRANTE = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,59}$/u;
/** Abaixo disto o pico da faixa é tratado como silêncio. */
export const PICO_MINIMO_DB = -50;
const MAX_MOOV = 16 * 1024 * 1024;

export class ReviewEsteiraErro extends RevisoesErro {}
const erro = (status: number, msg: string, codigo: string, extra?: Record<string, unknown>) => new ReviewEsteiraErro(status, msg, codigo, extra);

/** Procura uma faixa de áudio (handler `soun`) dentro da caixa `moov` de um MP4. Só lê a caixa de metadados. */
export async function mp4TemFaixaDeAudio(caminho: string): Promise<boolean | null> {
  const fh = await open(caminho, 'r');
  try {
    const { size } = await fh.stat();
    let pos = 0;
    let viuFtyp = false;
    while (pos + 8 <= size) {
      const cab = Buffer.alloc(16);
      await fh.read(cab, 0, 16, pos);
      let tam = cab.readUInt32BE(0);
      const tipo = cab.toString('latin1', 4, 8);
      let cabeca = 8;
      if (tam === 1) { tam = Number(cab.readBigUInt64BE(8)); cabeca = 16; } else if (tam === 0) tam = size - pos;
      if (tam < cabeca) return viuFtyp ? false : null;
      if (pos === 0) { if (tipo !== 'ftyp') return null; viuFtyp = true; }
      if (tipo === 'moov') {
        const len = Math.min(tam - cabeca, MAX_MOOV);
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, pos + cabeca);
        for (let i = buf.indexOf('hdlr', 0, 'latin1'); i >= 0; i = buf.indexOf('hdlr', i + 4, 'latin1')) {
          if (buf.toString('latin1', i + 12, i + 16) === 'soun') return true;
        }
        return false;
      }
      pos += tam;
    }
    return viuFtyp ? false : null;
  } finally { await fh.close(); }
}

type LinhaEntrada = { id: number; canal: string; episodio: string; etapa: string; revisao_id: string; revisao_hash: string; previa: string | null; registrado_por: string | null; criado_em: string };

export interface OpcoesReviewEsteira { memoria?: Memoria | undefined }

/**
 * Review Center ligado à esteira (OCE-71, parte servidor). Reaproveita o módulo de revisões (OCE-67): a revisão, o hash,
 * as aprovações e os comentários continuam lá. Aqui ficam a entrada pela esteira, o contrato da prévia 480p e as
 * regras de conflito. Nada é aprovado em nome de ninguém: decisão e feedback levam a identidade autenticada.
 */
export class ReviewEsteira {
  constructor(private readonly db: DatabaseSync, private readonly arquivos: Arquivos, private readonly revisoes: Revisoes, private readonly opcoes: OpcoesReviewEsteira = {}) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_review_entradas (
        id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, episodio TEXT NOT NULL, etapa TEXT NOT NULL,
        revisao_id TEXT NOT NULL, revisao_hash TEXT NOT NULL, previa TEXT, registrado_por TEXT, criado_em TEXT NOT NULL,
        UNIQUE (canal, episodio, etapa, revisao_hash));
    `);
  }

  link(canal: string, episodio: string, revisaoId: string, hash: string): LinkRevisao {
    const c = encodeURIComponent(canal), e = encodeURIComponent(episodio);
    return {
      canal, episodio, revisaoId, hash,
      api: `/api/morph/review/${c}/${e}/revisoes/${encodeURIComponent(revisaoId)}`,
      caminho: `#/revisao/morph/${c}/${e}/${encodeURIComponent(revisaoId)}?hash=${hash}`,
    };
  }

  // ---------- prévia 480p ----------
  /** Valida o contrato da prévia contra o arquivo real. Prévia muda ou incompleta é recusada; não há variante muda. */
  async validarPrevia(canal: string, episodio: string, bruto: unknown, revisaoHash: string): Promise<PreviaManifesto> {
    const o = bruto as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw erro(400, 'A prévia deve ser um objeto.', 'PREVIA_INVALIDA');
    if (o.altura !== 480) throw erro(422, 'A prévia padrão é 480p.', 'PREVIA_RESOLUCAO');
    const cam = o.camadas as Record<string, unknown> | undefined;
    const faltam = ([['narracao', 'narração'], ['animacao', 'animação'], ['soundDesign', 'sound design']] as const).filter(([k]) => cam?.[k] !== true).map(([, n]) => n);
    if (faltam.length) throw erro(422, `A prévia precisa de narração, animação e sound design; faltam: ${faltam.join(', ')}.`, 'PREVIA_INCOMPLETA', { faltam });
    const audio = o.audio as Record<string, unknown> | undefined;
    const pico = audio?.picoDb;
    if (!audio || typeof pico !== 'number' || !Number.isFinite(pico) || pico <= PICO_MINIMO_DB || typeof audio.canais !== 'number' || audio.canais < 1) {
      throw erro(422, 'Prévia sem áudio audível (muda) não entra no Review Center.', 'PREVIA_MUDA');
    }
    const sha = typeof o.sha256 === 'string' ? o.sha256.toLowerCase() : '';
    if (!SHA.test(sha)) throw erro(400, 'A prévia precisa do sha256 do arquivo.', 'PREVIA_INVALIDA');
    if (typeof o.duracaoS !== 'number' || !(o.duracaoS > 0) || !Number.isFinite(o.duracaoS)) throw erro(400, 'A prévia precisa de duracaoS positivo.', 'PREVIA_INVALIDA');
    if (o.revisaoHash !== revisaoHash) throw erro(409, 'A prévia declara outra revisão: ela não migra para esta.', 'PREVIA_OUTRA_REVISAO', { hash: revisaoHash });
    const ep = await this.arquivos.episodio(canal, episodio);
    const raiz = await this.arquivos.pastaDoCanal(canal);
    let rel: string;
    try { rel = normalizarRelativo(o.arquivo); } catch { throw erro(400, 'Caminho da prévia inválido.', 'PREVIA_INVALIDA'); }
    if (!rel.startsWith(ep.pasta + '/') || !/\.mp4$/i.test(rel)) throw erro(400, 'A prévia é um .mp4 dentro da pasta do episódio.', 'PREVIA_INVALIDA');
    const real = await this.arquivoDaPrevia(raiz, rel);
    if (await sha256Arquivo(real) !== sha) throw erro(409, 'O arquivo da prévia não tem o sha256 declarado.', 'PREVIA_ALTERADA');
    const temAudio = await mp4TemFaixaDeAudio(real);
    if (temAudio === null) throw erro(400, 'O arquivo não é um MP4 válido.', 'PREVIA_INVALIDA');
    if (!temAudio) throw erro(422, 'O MP4 não tem faixa de áudio: prévia muda recusada.', 'PREVIA_MUDA');
    return {
      arquivo: rel, sha256: sha, altura: 480, duracaoS: o.duracaoS, revisaoHash,
      camadas: { narracao: true, animacao: true, soundDesign: true },
      audio: { codec: typeof audio.codec === 'string' ? audio.codec.slice(0, 20) : 'desconhecido', canais: audio.canais, picoDb: pico },
    };
  }

  private async arquivoDaPrevia(raiz: string, rel: string): Promise<string> {
    try {
      const real = await resolverSeguro(raiz, rel);
      if (!(await stat(real)).isFile()) throw erro(404, 'Prévia indisponível.', 'PREVIA_INVALIDA');
      return real;
    } catch (e) {
      if (e instanceof ReviewEsteiraErro) throw e;
      if (e instanceof CaminhoInseguro) throw erro(400, 'Caminho da prévia inválido.', 'PREVIA_INVALIDA');
      throw erro(404, 'Prévia indisponível.', 'PREVIA_INVALIDA');
    }
  }

  /** Reconfere o arquivo antes de servir ou de aceitar decisão sobre a prévia. */
  async arquivoVerificado(canal: string, episodio: string, entradaId: number): Promise<{ caminho: string; bytes: number; previa: PreviaManifesto }> {
    const linha = this.linha(canal, episodio, entradaId);
    const previa = linha.previa ? JSON.parse(linha.previa) as PreviaManifesto : null;
    if (!previa) throw erro(404, 'Esta entrada não tem prévia.', 'PREVIA_OBRIGATORIA');
    const real = await this.arquivoDaPrevia(await this.arquivos.pastaDoCanal(canal), previa.arquivo);
    if (await sha256Arquivo(real) !== previa.sha256) throw erro(409, 'O arquivo da prévia foi alterado depois do registro.', 'PREVIA_ALTERADA');
    return { caminho: real, bytes: (await stat(real)).size, previa };
  }

  // ---------- entrada pela esteira ----------
  private linha(canal: string, episodio: string, id: number): LinhaEntrada {
    const l = this.db.prepare('SELECT * FROM morph_review_entradas WHERE canal=? AND episodio=? AND id=?').get(canal, episodio, id) as LinhaEntrada | undefined;
    if (!l) throw erro(404, 'Entrada de revisão inexistente.', 'ENTRADA_INEXISTENTE');
    return l;
  }

  /** Registra que a esteira colocou uma revisão exata na fila do Review Center. Não decide nada. Idempotente por etapa e hash. */
  async registrarEntrada(canal: string, episodio: string, corpo: Record<string, unknown>) {
    const etapa = corpo.etapa;
    if (typeof etapa !== 'string' || !ETAPA.test(etapa)) throw erro(400, 'etapa: identificador da etapa da esteira.', 'ETAPA_INVALIDA');
    if (typeof corpo.revisao !== 'string' || !corpo.revisao) throw erro(400, 'Informe a revisão (id ou hash).', 'HASH_AUSENTE');
    const por = corpo.registradoPor === undefined ? null : (typeof corpo.registradoPor === 'string' && REGISTRANTE.test(corpo.registradoPor) ? corpo.registradoPor : null);
    const aberta = await this.revisoes.abrir(canal, episodio, corpo.revisao);
    const rev = aberta.revisao;
    if (!rev.integra) throw erro(409, 'Revisão adulterada não entra no Review Center.', 'REVISAO_ADULTERADA');
    if (corpo.hash !== undefined && corpo.hash !== rev.hash) throw erro(409, 'O hash informado não é o desta revisão.', 'HASH_OBSOLETO', { hash: rev.hash });
    let previa: PreviaManifesto | null = null;
    if (corpo.previa !== undefined && corpo.previa !== null) previa = await this.validarPrevia(canal, episodio, corpo.previa, rev.hash);
    else if (etapa === 'previa_480p') throw erro(422, 'A etapa previa_480p exige o manifesto da prévia.', 'PREVIA_OBRIGATORIA');
    const info = this.db.prepare('INSERT OR IGNORE INTO morph_review_entradas (canal, episodio, etapa, revisao_id, revisao_hash, previa, registrado_por, criado_em) VALUES (?,?,?,?,?,?,?,?)')
      .run(canal, episodio, etapa, rev.id, rev.hash, previa ? JSON.stringify(previa) : null, por, new Date().toISOString());
    const linha = this.db.prepare('SELECT * FROM morph_review_entradas WHERE canal=? AND episodio=? AND etapa=? AND revisao_hash=?').get(canal, episodio, etapa, rev.hash) as LinhaEntrada;
    const nova = Number(info.changes) === 1;
    if (!nova && previa && linha.previa !== JSON.stringify(previa)) throw erro(409, 'Esta etapa já tem entrada para esta revisão com outra prévia.', 'ENTRADA_EXISTENTE', { id: linha.id });
    return { criada: nova, entrada: await this.paraEntrada(canal, episodio, linha, aberta.atual ? { id: rev.id, hash: rev.hash } : await this.cabeca(canal, episodio)) };
  }

  /**
   * Chamada pelo Production Studio quando um passo com portão é concluído por uma pessoa: coloca na fila a revisão exata do passo.
   * Exige o id (`rev-NNNN`) e o hash da revisão que o passo mostra; nunca usa a cabeça atual do episódio. Não decide nada.
   */
  async entrarDoPasso(canal: string, episodio: string, p: { etapa: string; revisao?: unknown; hash?: unknown; previa?: unknown; registradoPor?: string | null }) {
    if (typeof p.revisao !== 'string' || !/^rev-\d+$/.test(p.revisao)) throw erro(400, 'Informe a revisão exata do passo (revisao: id rev-NNNN); a revisão atual do episódio não é presumida.', 'REVISAO_OBRIGATORIA');
    if (typeof p.hash !== 'string' || !SHA.test(p.hash)) throw erro(400, 'Informe o hash da revisão que o passo mostra (hash).', 'HASH_AUSENTE');
    const v = await this.registrarEntrada(canal, episodio, { etapa: p.etapa, revisao: p.revisao, hash: p.hash, ...(p.previa !== undefined ? { previa: p.previa } : {}), ...(p.registradoPor ? { registradoPor: p.registradoPor } : {}) });
    return v.entrada;
  }

  private async cabeca(canal: string, episodio: string): Promise<{ id: string; hash: string } | null> {
    const l = await this.revisoes.listar(canal, episodio);
    const c = l.revisoes.find(r => r.id === l.cabeca);
    return c ? { id: c.id, hash: c.hash } : null;
  }

  private decisaoAtual(canal: string, episodio: string, id: string, hash: string) {
    const d = this.db.prepare('SELECT decisao, autor, criado_em AS criadoEm FROM morph_revisao_aprovacoes WHERE canal=? AND episodio=? AND revisao_id=? AND revisao_hash=? ORDER BY id DESC LIMIT 1').get(canal, episodio, id, hash) as { decisao: DecisaoReviewEsteira; autor: string; criadoEm: string } | undefined;
    return d ?? null;
  }

  private async paraEntrada(canal: string, episodio: string, l: LinhaEntrada, cabeca: { id: string; hash: string } | null, integra = true): Promise<EntradaReview> {
    const decisao = this.decisaoAtual(canal, episodio, l.revisao_id, l.revisao_hash);
    const superada = !!cabeca && cabeca.hash !== l.revisao_hash;
    const situacao: SituacaoEntrada = !integra ? 'adulterada' : decisao ? decisao.decisao : superada ? 'superada' : 'pendente';
    return {
      id: l.id, canal, episodio, etapa: l.etapa, revisaoId: l.revisao_id, hash: l.revisao_hash, criadoEm: l.criado_em, registradoPor: l.registrado_por,
      previa: l.previa ? JSON.parse(l.previa) as PreviaManifesto : null, situacao, decisao,
      link: this.link(canal, episodio, l.revisao_id, l.revisao_hash), atual: superada ? cabeca : null,
    };
  }

  /** Fila do episódio: cada entrada aponta para a revisão exata (id + hash), nunca para "a última". */
  async fila(canal: string, episodio: string) {
    const l = await this.revisoes.listar(canal, episodio);
    const cab = l.revisoes.find(r => r.id === l.cabeca);
    const cabeca = cab ? { id: cab.id, hash: cab.hash } : null;
    const integras = new Map(l.revisoes.map(r => [r.id, r.integra]));
    const linhas = this.db.prepare('SELECT * FROM morph_review_entradas WHERE canal=? AND episodio=? ORDER BY id').all(canal, episodio) as LinhaEntrada[];
    const entradas = await Promise.all(linhas.map(x => this.paraEntrada(canal, episodio, x, cabeca, integras.get(x.revisao_id) !== false)));
    return { canal, episodio, cabeca, entradas };
  }

  /** Abre uma revisão exata: dados, timeline, entradas da esteira, prévias e feedback anotado, tudo preso ao hash. */
  async abrir(canal: string, episodio: string, ref: string) {
    const aberta = await this.revisoes.abrir(canal, episodio, ref);
    const rev = aberta.revisao;
    const cabeca = aberta.atual ? { id: rev.id, hash: rev.hash } : await this.cabeca(canal, episodio);
    const linhas = this.db.prepare('SELECT * FROM morph_review_entradas WHERE canal=? AND episodio=? AND revisao_hash=? ORDER BY id').all(canal, episodio, rev.hash) as LinhaEntrada[];
    const feedback = [...aberta.comentarios as { timecodeS: number | null; id: number }[]].sort((a, b) => (a.timecodeS ?? Infinity) - (b.timecodeS ?? Infinity) || a.id - b.id);
    return {
      link: this.link(canal, episodio, rev.id, rev.hash), revisao: rev, timeline: aberta.timeline, atual: aberta.atual, cabeca,
      decisoes: aberta.aprovacoes, feedback,
      entradas: await Promise.all(linhas.map(l => this.paraEntrada(canal, episodio, l, cabeca, rev.integra))),
    };
  }

  // ---------- feedback e decisão ----------
  private async conferir(canal: string, episodio: string, ref: string, hash: unknown) {
    if (typeof hash !== 'string' || !SHA.test(hash)) throw erro(400, 'Informe o hash da revisão que você viu.', 'HASH_AUSENTE');
    const aberta = await this.revisoes.abrir(canal, episodio, ref);
    const rev = aberta.revisao;
    if (!rev.integra) throw erro(409, 'Revisão adulterada não recebe feedback nem decisão.', 'REVISAO_ADULTERADA');
    if (hash !== rev.hash) {
      const cab = await this.cabeca(canal, episodio);
      throw erro(409, 'O hash informado não é o desta revisão: nada migra para outra revisão.', 'HASH_OBSOLETO', { hash: rev.hash, atual: cab });
    }
    return aberta;
  }

  /** Comentário por cena, posição e timecode, gravado na revisão e no hash exatos. Revisões antigas continuam comentáveis em seus próprios links. */
  async comentar(canal: string, episodio: string, ref: string, autor: string, corpo: Record<string, unknown>) {
    const aberta = await this.conferir(canal, episodio, ref, corpo.hash);
    const num = (k: string, min: number, max: number) => {
      const v = corpo[k];
      if (v === undefined || v === null) return undefined;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw erro(400, `${k} fora do intervalo.`, 'ANCORA_INVALIDA');
      return v;
    };
    const posX = num('posX', 0, 1), posY = num('posY', 0, 1), timecodeS = num('timecodeS', 0, 86_400);
    if ((posX === undefined) !== (posY === undefined)) throw erro(400, 'Posição exige posX e posY.', 'ANCORA_INVALIDA');
    if (corpo.cena !== undefined) {
      const cenas = (aberta.timeline as { cenas?: { id: string }[] } | null)?.cenas ?? [];
      if (typeof corpo.cena !== 'string' || !cenas.some(c => c.id === corpo.cena)) throw erro(400, 'A cena não existe nesta revisão.', 'ANCORA_INVALIDA');
    }
    if (timecodeS !== undefined) {
      const dur = (await this.duracaoDaPrevia(canal, episodio, aberta.revisao.hash));
      if (dur !== null && timecodeS > dur) throw erro(400, 'O timecode passa da duração da prévia desta revisão.', 'ANCORA_INVALIDA', { duracaoS: dur });
    }
    return this.revisoes.comentar(canal, episodio, ref, { ...corpo, autor });
  }

  private async duracaoDaPrevia(canal: string, episodio: string, hash: string): Promise<number | null> {
    const l = this.db.prepare('SELECT previa FROM morph_review_entradas WHERE canal=? AND episodio=? AND revisao_hash=? AND previa IS NOT NULL ORDER BY id DESC LIMIT 1').get(canal, episodio, hash) as { previa: string } | undefined;
    return l ? (JSON.parse(l.previa) as PreviaManifesto).duracaoS : null;
  }

  /**
   * Decisão de uma pessoa autenticada sobre o hash exato que ela viu. Só a revisão atual recebe decisão; entradas com
   * prévia exigem o arquivo íntegro. Depois de gravada, alimenta a Memória Criativa (aprovação, correção ou rejeição).
   */
  async decidir(canal: string, episodio: string, ref: string, autor: string, corpo: Record<string, unknown>) {
    const aberta = await this.conferir(canal, episodio, ref, corpo.hash);
    const rev = aberta.revisao;
    if (!aberta.atual) {
      throw erro(409, 'Esta revisão foi superada; a decisão vale só para a revisão atual.', 'REVISAO_SUPERADA', { atual: await this.cabeca(canal, episodio) });
    }
    const entradas = this.db.prepare('SELECT * FROM morph_review_entradas WHERE canal=? AND episodio=? AND revisao_hash=? AND previa IS NOT NULL').all(canal, episodio, rev.hash) as LinhaEntrada[];
    for (const e of entradas) await this.arquivoVerificado(canal, episodio, e.id);
    const etapa = typeof corpo.etapa === 'string' && ETAPA.test(corpo.etapa) ? corpo.etapa : undefined;
    if (etapa === 'previa_480p' && !entradas.some(e => e.etapa === 'previa_480p')) throw erro(422, 'Sem prévia 480p registrada para esta revisão.', 'PREVIA_OBRIGATORIA');
    const r = await this.revisoes.decidir(canal, episodio, ref, { ...corpo, autor });
    const escolha = ({ aprovada: 'aprovado', ajuste: 'alteracoes_solicitadas', reprovada: 'reprovado' } as const)[r.decisao as DecisaoReviewEsteira];
    let memoria: 'registrada' | 'indisponivel' = 'indisponivel';
    if (this.opcoes.memoria) {
      const comentarios = (aberta.comentarios as { texto: string }[]).map(c => c.texto);
      try {
        await this.opcoes.memoria.registrarDecisaoReview({
          canal, producao: episodio, ...(etapa ? { etapa } : {}), escolha, revisaoId: rev.id, hash: rev.hash, comentarios, autor,
          chave: `review-esteira:${canal}:${episodio}:${rev.hash}:${r.id}`,
        });
        memoria = 'registrada';
      } catch { /* a memória nunca derruba a decisão */ }
    }
    return { ...r, memoria, link: this.link(canal, episodio, rev.id, rev.hash) };
  }
}

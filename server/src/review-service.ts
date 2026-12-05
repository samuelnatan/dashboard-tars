import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { AncoraComentario, EntregaDecisao, EscolhaRevisao } from '../../shared/contrato.js';
import { lerAck } from './review-ack.js';
import { ComentariosRevisao } from './review-feedback.js';
import { ReviewOutbox, type RegistroOutbox, type ResultadoEnvio, type TentativaEnvio } from './review-outbox.js';
import type { Revisoes } from './revisoes.js';
import { eventoDecisao } from './review-webhook.js';

export type AutorReview = { kind: 'humana'; id: string; name: string; role: string };
type EnviarDecisao = (linha: RegistroOutbox) => Promise<ResultadoEnvio>;
const escolhas = new Set<EscolhaRevisao>(['aprovado', 'alteracoes_solicitadas', 'reprovado']);
const hashHex = /^[a-f0-9]{64}$/;
function lerAncora(corpo: Record<string, unknown>): AncoraComentario | null {
  const { kind, ancora } = corpo;
  if (kind === 'geral' || kind === undefined && corpo.heading === null) return { kind: 'geral' };
  if (kind === undefined && typeof corpo.heading === 'string' && corpo.heading.trim() && corpo.heading.length <= 512) {
    return { kind: 'secao', anchor: { heading: corpo.heading } };
  }
  if (typeof ancora !== 'string' || !ancora.trim() || ancora.length > 4000) return null;
  if (kind === 'secao' && ancora.length <= 512) {
    const linha = corpo.linha;
    const anchor = { heading: ancora, line_start: typeof linha === 'number' && Number.isSafeInteger(linha) && linha > 0 ? linha : undefined };
    return { kind, anchor };
  }
  if (kind === 'trecho') return { kind, anchor: { quote: ancora } };
  if (kind === 'timestamp' && /^\d{2}:[0-5]\d:[0-5]\d\.\d{3}$/.test(ancora)) return { kind, anchor: { start: ancora } };
  if (kind === 'cena' && /^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/.test(ancora)) return { kind, anchor: { scene_id: ancora } };
  return null;
}

export class ErroReview extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export class FeedbackReview {
  private readonly comentarios: ComentariosRevisao;
  private readonly outbox: ReviewOutbox;

  constructor(db: DatabaseSync, private readonly revisoes: Revisoes, enviar: EnviarDecisao,
    private readonly redigir: (texto: string) => string, readonly test: boolean,
    private readonly brain: string, private readonly prazoAck: number) {
    this.comentarios = new ComentariosRevisao(db);
    this.outbox = new ReviewOutbox(db, enviar, linha => {
      if (!this.revisoes.caminhoVisivel(linha.arquivo)) return false;
      try { return JSON.parse(linha.conteudo)?.test === this.test; }
      catch { return false; }
    });
  }

  processar() { return this.outbox.executar(); }

  private vencida(linha: RegistroOutbox) {
    return linha.estado === 'enviada' && !!linha.ultimo_envio_em &&
      Date.now() - Date.parse(linha.ultimo_envio_em) >= this.prazoAck;
  }

  private alvo(id: string, artefatoId: string, autor: AutorReview | null) {
    const revisao = this.revisoes.obter(id);
    const artefato = revisao?.artefatos.find(a => a.id === artefatoId && a.estado === 'disponivel');
    if (!revisao || !artefato || !hashHex.test(artefato.sha256)) throw new ErroReview(404, 'Artefato indisponível.');
    const podeComentar = !!autor && revisao.decisao_humana && revisao.linha !== 'historica';
    const podeDecidir = podeComentar && revisao.vigente === true && !revisao.diagnostico && revisao.decisao_disponivel === true &&
      revisao.estado === 'aguardando_revisao' && (!revisao.artefato_principal || revisao.artefato_principal === artefatoId);
    return { revisao, artefato, podeComentar, podeDecidir };
  }

  async obter(id: string, artefatoId: string, autor: AutorReview | null) {
    const { artefato, podeComentar, podeDecidir } = this.alvo(id, artefatoId, autor);
    const decisoes: EntregaDecisao[] = [];
    for (const linha of this.outbox.listar(id)) {
      const decisao = JSON.parse(linha.conteudo);
      if (decisao.artifact_id !== artefatoId || decisao.test !== this.test) continue;
      const ack = await lerAck(linha, this.test, this.redigir);
      const proxima = linha.estado === 'falha_envio' ? new Date(linha.proxima).toISOString() : null;
      const attempts = JSON.parse(linha.attempts) as TentativaEnvio[];
      const evento = await eventoDecisao(linha, this.brain).catch(() => undefined);
      const outbox: EntregaDecisao['outbox'] = evento && linha.estado !== 'gravando' && linha.registrada_em ? {
        schema_version: '1.0.0', contract: 'decisao-outbox', ...evento, status: linha.estado,
        registered_at: linha.registrada_em, sent_at: linha.enviada_em ?? undefined,
        next_retry_at: proxima ?? undefined, last_error: attempts.at(-1)?.error, attempts,
      } : undefined;
      decisoes.push({
        id: linha.id, decision: decisao.decision, test: decisao.test, estado: linha.estado,
        registrada_em: linha.registrada_em, falha_em: linha.falha_em, enviada_em: linha.enviada_em, tentativa: linha.tentativa,
        ack, sem_confirmacao: !ack && this.vencida(linha), proxima_tentativa_em: proxima, outbox,
      });
    }
    return {
      comentarios: autor ? this.comentarios.listar(id, artefatoId, artefato.sha256, autor.id) : [],
      decisoes, pode_comentar: podeComentar, pode_decidir: podeDecidir && !decisoes.length,
      test: this.test && this.revisoes.fixture(id, process.env.PAINEL_REVIEW_TEST_PROJECT),
    };
  }

  async alterar(id: string, artefatoId: string, autor: AutorReview | null, corpo: Record<string, unknown>) {
    const { revisao, artefato, podeComentar, podeDecidir } = this.alvo(id, artefatoId, autor);
    if (!autor || !podeComentar) throw new ErroReview(403, 'Identidade de revisão indisponível.');
    if (corpo.acao === 'comentar') {
      const { texto } = corpo;
      const ancora = lerAncora(corpo);
      if (typeof texto !== 'string' || !texto.trim() || texto.length > 4000 || !ancora) {
        throw new ErroReview(400, 'Comentário inválido.');
      }
      if (!await this.revisoes.arquivo(id, artefatoId)) throw new ErroReview(409, 'Artefato alterado ou indisponível.');
      if (!this.comentarios.adicionar(id, artefatoId, artefato.sha256, autor.id, texto.trim(), ancora)) {
        throw new ErroReview(409, 'Limite de comentários da versão atingido.');
      }
    } else if (corpo.acao === 'reenviar') {
      const linha = this.outbox.listar(id).find(linha => {
        if (linha.id !== corpo.id) return false;
        const decisao = JSON.parse(linha.conteudo);
        return decisao.artifact_id === artefatoId && decisao.test === this.test;
      });
      if (!linha || await lerAck(linha, this.test, this.redigir) || !this.outbox.reenviar(id, linha.id, this.vencida(linha))) {
        throw new ErroReview(409, 'A decisão ainda não pode ser reenviada.');
      }
      void this.processar().catch(() => undefined);
    } else if (corpo.acao === 'decidir') {
      const { escolha, manifesto_sha256: hash, requisicao } = corpo;
      if (!escolhas.has(escolha as EscolhaRevisao) || typeof hash !== 'string' || !hashHex.test(hash) ||
          typeof requisicao !== 'string' || !/^[a-f0-9-]{36}$/.test(requisicao)) {
        throw new ErroReview(400, 'Decisão inválida.');
      }
      const chave = `${autor.id}:${id}:${artefatoId}:${hash}:${requisicao}`;
      const anterior = this.outbox.porRequisicao(chave);
      if (anterior) {
        if (JSON.parse(anterior.conteudo).decision !== escolha) throw new ErroReview(409, 'Esta solicitação já foi usada.');
        return this.obter(id, artefatoId, autor);
      }
      if (!podeDecidir) throw new ErroReview(409, 'A revisão selecionada não está vigente para decisão.');
      const alvo = await this.revisoes.alvoDecisao(id, artefatoId, hash);
      if (!alvo) throw new ErroReview(409, 'A revisão ou o artefato foi alterado. Reabra a versão atual.');
      const comments = this.comentarios.listar(id, artefatoId, artefato.sha256, autor.id);
      if (!comments.length && escolha !== 'aprovado') throw new ErroReview(400, 'Registre um comentário antes de confirmar.');
      const created_at = new Date().toISOString();
      const decision_id = `${this.test ? 'e2e' : 'dec'}-${id.replaceAll('.', '_')}-${created_at.replace(/[-:]/g, '').slice(0, 15)}Z-${randomBytes(3).toString('hex')}`;
      const conteudo = JSON.stringify({
        schema_version: '1.0.0', contract: 'decisao-de-revisao', decision_id, revision_id: id,
        snapshot: { project: revisao.projeto ?? 'canais', channel: revisao.sem_canal ? undefined : revisao.canal_id, work_id: revisao.video_id,
          stage: revisao.etapa, line: revisao.linha ?? 'principal' },
        artifact_id: artefatoId, artifact_path: alvo.artefato.path, artifact_sha256: artefato.sha256,
        manifest_sha256: hash, decision: escolha, comments, actor: autor, created_at, test: this.test,
      }, null, 2) + '\n';
      const linha = this.outbox.reservar(chave, {
        id: decision_id, revisao: id, arquivo: join(alvo.decisoes, `${decision_id}.json`), conteudo,
      });
      if (!linha || JSON.parse(linha.conteudo).decision !== escolha) throw new ErroReview(409, 'Já existe uma decisão nesta revisão.');
      void this.processar().catch(() => undefined);
    } else {
      throw new ErroReview(400, 'Ação de revisão inválida.');
    }
    return this.obter(id, artefatoId, autor);
  }
}

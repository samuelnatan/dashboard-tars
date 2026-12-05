import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { EntregaDecisao, EscolhaRevisao } from '../../shared/contrato.js';
import { lerAck } from './review-ack.js';
import { ComentariosRevisao } from './review-feedback.js';
import { ReviewOutbox, type RegistroOutbox } from './review-outbox.js';
import type { Revisoes } from './revisoes.js';

export type AutorReview = { kind: 'humana'; id: string; name: string; role: string };
type EnviarDecisao = (linha: RegistroOutbox) => Promise<boolean>;
const escolhas = new Set<EscolhaRevisao>(['aprovado', 'alteracoes_solicitadas', 'reprovado']);
const hashHex = /^[a-f0-9]{64}$/;

export class ErroReview extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export class FeedbackReview {
  private readonly comentarios: ComentariosRevisao;
  private readonly outbox: ReviewOutbox;

  constructor(db: DatabaseSync, private readonly revisoes: Revisoes, enviar: EnviarDecisao,
    private readonly redigir: (texto: string) => string, readonly test: boolean) {
    this.comentarios = new ComentariosRevisao(db);
    this.outbox = new ReviewOutbox(db, enviar);
  }

  processar() { return this.outbox.executar(); }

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
      decisoes.push({
        id: linha.id, decision: decisao.decision, test: decisao.test, estado: linha.estado,
        registrada_em: linha.registrada_em, falha_em: linha.falha_em, enviada_em: linha.enviada_em, tentativa: linha.tentativa,
        ack: await lerAck(linha, this.test, this.redigir),
      });
    }
    return {
      comentarios: autor ? this.comentarios.listar(id, artefatoId, artefato.sha256, autor.id) : [],
      decisoes, pode_comentar: podeComentar, pode_decidir: podeDecidir && !decisoes.length, test: this.test,
    };
  }

  async alterar(id: string, artefatoId: string, autor: AutorReview | null, corpo: Record<string, unknown>) {
    const { revisao, artefato, podeComentar, podeDecidir } = this.alvo(id, artefatoId, autor);
    if (!autor || !podeComentar) throw new ErroReview(403, 'Identidade de revisão indisponível.');
    if (corpo.acao === 'comentar') {
      const { texto, heading } = corpo;
      if (typeof texto !== 'string' || !texto.trim() || texto.length > 4000 ||
          heading !== null && (typeof heading !== 'string' || !heading.trim() || heading.length > 512)) {
        throw new ErroReview(400, 'Comentário inválido.');
      }
      if (!await this.revisoes.arquivo(id, artefatoId)) throw new ErroReview(409, 'Artefato alterado ou indisponível.');
      if (!this.comentarios.adicionar(id, artefatoId, artefato.sha256, autor.id, texto.trim(), heading)) {
        throw new ErroReview(409, 'Limite de comentários da versão atingido.');
      }
    } else if (corpo.acao === 'reenviar') {
      const linha = this.outbox.listar(id).find(linha => linha.id === corpo.id);
      if (!linha || await lerAck(linha, this.test, this.redigir) || !this.outbox.reenviar(id, linha.id)) {
        throw new ErroReview(409, 'A decisão não está em falha de envio.');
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
      const decision_id = `dec-${id.replaceAll('.', '_')}-${created_at.replace(/[-:]/g, '').slice(0, 15)}Z-${randomBytes(3).toString('hex')}`;
      const conteudo = JSON.stringify({
        schema_version: '1.0.0', contract: 'decisao-de-revisao', decision_id, revision_id: id,
        snapshot: { project: alvo.manifesto.project ?? 'canais', channel: revisao.canal_id, work_id: revisao.video_id,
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

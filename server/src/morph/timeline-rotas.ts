import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { rotasMorph } from '../../../shared/morph.js';
import type { Morph } from './index.js';
import { lerCorpo } from '../http.js';
import { ArquivosErro, type Arquivos } from './arquivos.js';
import { MotorIndisponivel, MotorRecusou } from './porta.js';
import { ProducaoErro, type Producao } from './producao.js';
import { Execucao, ExecucaoErro } from './execucao.js';
import { TimelinePersistencia } from './timeline-persistencia.js';
import { EditorRenderErro, type EditorRenderJobs } from './editor-render.js';
import type { Render } from './render.js';

type Resposta = (status: number, dados: unknown) => void;
const OPS = new Set(['mover', 'aparar', 'dividir', 'editar', 'trilha', 'cortar_trecho', 'apagar', 'duplicar']);
const BASE = rotasMorph.timeline;
const PROJECOES = ['storyboard', 'blocos', 'timeline'];
const DESDE_BLOCO = ['voz', 'so_voz', 'tempos', 'direcao', 'midia', 'legenda', 'render_cenas', 'montagem'];
const MAX_EDITOR_BODY = 2_200_000;

async function lerCorpoEditor(req: IncomingMessage): Promise<Record<string, unknown>> {
  const partes: Buffer[] = [];
  let bytes = 0;
  for await (const parte of req) {
    bytes += parte.length;
    if (bytes > MAX_EDITOR_BODY) throw new EditorRenderErro(413, 'EDITOR_SNAPSHOT_GRANDE', 'Pedido editor excede o limite de 2,2 MB.');
    partes.push(Buffer.from(parte));
  }
  const corpo = JSON.parse(Buffer.concat(partes).toString('utf8')) as unknown;
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new EditorRenderErro(400, 'EDITOR_INVALIDO', 'Pedido editor deve ser um objeto JSON.');
  return corpo as Record<string, unknown>;
}

function renderAfetado(op: string, args: Record<string, unknown>): boolean {
  if (['mover', 'aparar', 'dividir', 'cortar_trecho', 'apagar', 'duplicar'].includes(op)) return true;
  if (op === 'editar') return Object.keys(args).some(k => k !== 'clipe' && k !== 'nome');
  if (op === 'trilha') return ['escondida', 'muda', 'abaixa_db', 'apagar', 'ordem', 'criar', 'papel'].includes(String(args.acao));
  return false;
}

const invalidacaoDocumento = (render: boolean) => ({ versao: 0, escopo: 'documento' as const, dependencias: render ? ['montagem'] : [], estado: render ? 'pendente' as const : 'nao_afetado' as const });

/** Ponte segura entre as vistas MORPH e a fonte persistida do motor. Nenhum request do browser chega à porta 4330. */
export async function tratarTimeline(arquivos: Arquivos, morph: Pick<Morph, 'porta'>, producao: Producao, execucao: Execucao, persistencia: TimelinePersistencia,
  editorJobs: EditorRenderJobs, render: Render, req: IncomingMessage, path: string, json: Resposta, res?: ServerResponse): Promise<boolean> {
  if (path !== BASE && !path.startsWith(BASE + '/')) return false;
  const partes = path.slice(BASE.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (partes.length < 2 || partes.length > 5) { json(404, { erro: 'Rota de timeline inexistente.' }); return true; }
    const [canal, episodio, acao, jobId, artefato] = partes;
    if (acao === 'editor-jobs') {
      if (req.method === 'POST' && !jobId) {
        const corpo = await lerCorpoEditor(req);
        const resultado = await editorJobs.criar(canal!, episodio!, corpo.editor);
        render.despachante?.acordar();
        json(resultado.reaproveitado ? 200 : 202, resultado);
        return true;
      }
      if (req.method === 'GET' && jobId && !artefato) {
        const job = render.fila.obter(jobId);
        let recebido = render.recebedor?.obter(jobId) ?? null;
        if (job.estado === 'concluido' && !recebido && render.recebedor) recebido = await render.recebedor.receber(jobId);
        const resultado = await editorJobs.status(jobId, recebido);
        json(200, { ...resultado, previsualizacaoUrl: resultado.recebido && !resultado.stale ? `${BASE}/${encodeURIComponent(canal!)}/${encodeURIComponent(episodio!)}/editor-jobs/${encodeURIComponent(jobId)}/arquivo` : null });
        return true;
      }
      if (req.method === 'GET' && jobId && artefato === 'arquivo') {
        if (!res || !render.recebedor) { json(404, { erro: 'Prévia recebida indisponível.' }); return true; }
        const job = render.fila.obter(jobId);
        let recebido = render.recebedor.obter(jobId);
        if (job.estado === 'concluido' && !recebido) recebido = await render.recebedor.receber(jobId);
        const estadoAtual = await editorJobs.status(jobId, recebido);
        if (estadoAtual.stale || !estadoAtual.recebido) { json(409, { erro: 'A prévia pertence a uma revisão superada ou ainda não foi recebida.', codigo: 'PREVIEW_STALE' }); return true; }
        const caminho = render.recebedor.arquivoRecebido(jobId);
        if (!caminho) { json(404, { erro: 'Prévia recebida indisponível.' }); return true; }
        const tamanho = (await stat(caminho)).size;
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': tamanho, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        createReadStream(caminho).pipe(res);
        return true;
      }
      if (req.method === 'POST' && jobId) {
        json(200, { job: render.fila.cancelar(jobId) });
        return true;
      }
      json(405, { erro: 'Método de job editor não permitido.' });
      return true;
    }
    const ep = await arquivos.episodio(canal!, episodio!);
    const projetoProduzido = producao.projetoMotor(canal!, episodio!);
    const projetoManifesto = ep.motor?.projeto;
    if (projetoProduzido && projetoManifesto && projetoProduzido !== projetoManifesto) {
      json(409, { erro: 'O projeto do manifesto difere do projeto persistido pela produção; reconcilie antes de editar.', codigo: 'PROJETO_MOTOR_DIVERGENTE' }); return true;
    }
    const projeto = projetoProduzido ?? projetoManifesto;
    if (!projeto) { json(409, { erro: 'Este episódio não tem um projeto do motor vinculado.', codigo: 'MOTOR_NAO_VINCULADO' }); return true; }
    const ler = async () => morph.porta.lerLinha(projeto);
    if (req.method === 'GET' && !acao) {
      const estado = await ler();
      const regeneracao = await morph.porta.capacidadesRegeneracaoLinha(projeto);
      json(200, { ...(estado as Record<string, unknown>), canal, episodio, projeto, regeneracao, invalidacao: persistencia.ler(canal!, episodio!), itemTars: execucao.itemDoVideo(episodio!) });
      return true;
    }
    if (req.method !== 'POST' || !acao) { json(req.method === 'GET' || req.method === 'POST' ? 404 : 405, { erro: 'Rota de timeline inexistente.' }); return true; }
    const corpo = await lerCorpo(req);
    if (acao === 'op') {
      const op = String(corpo.op ?? ''), args = corpo.args;
      if (!OPS.has(op) || !args || typeof args !== 'object' || Array.isArray(args)) { json(400, { erro: 'Operação ou argumentos de timeline inválidos.' }); return true; }
      const argsValidos = args as Record<string, unknown>;
      const resultado = await morph.porta.operarLinha(projeto, op, argsValidos);
      const atual = await ler() as { documento?: { versao?: number } } & Record<string, unknown>;
      const invalidacao = persistencia.gravar(canal!, episodio!, projeto, { ...invalidacaoDocumento(renderAfetado(op, argsValidos)), versao: atual.documento?.versao ?? 0 });
      json(200, { ...atual, resultado, invalidacao, projecoes: PROJECOES });
      return true;
    }
    if (acao === 'desfazer' || acao === 'refazer') {
      const resultado = await morph.porta.historicoLinha(projeto, acao);
      const atual = await ler() as { documento?: { versao?: number } } & Record<string, unknown>;
      const invalidacao = persistencia.gravar(canal!, episodio!, projeto, { ...invalidacaoDocumento(true), versao: atual.documento?.versao ?? 0 });
      json(200, { ...atual, resultado, invalidacao, projecoes: PROJECOES });
      return true;
    }
    if (acao === 'regenerar-cena') {
      const cena = Number(corpo.cena);
      if (!Number.isSafeInteger(cena) || cena < 0) { json(400, { erro: 'Informe uma cena válida.' }); return true; }
      if (corpo.confirmado !== true) { json(400, { erro: 'Confirme explicitamente a solicitação de regeneração (confirmado: true).' }); return true; }
      const resultado = await morph.porta.regenerarCenaLinha(projeto, cena);
      const atual = await ler() as { documento?: { versao?: number } } & Record<string, unknown>;
      const invalidacao = persistencia.gravar(canal!, episodio!, projeto, { versao: atual.documento?.versao ?? 0, escopo: 'cena', alvo: cena, dependencias: ['midia-da-cena', 'timeline', 'montagem'], estado: 'pendente' });
      json(202, { ...atual, resultado, invalidacao, projecoes: PROJECOES });
      return true;
    }
    if (acao === 'regenerar-bloco') {
      const bloco = Number(corpo.bloco), desde = String(corpo.desde ?? 'voz');
      if (!Number.isSafeInteger(bloco) || bloco < 1 || !DESDE_BLOCO.includes(desde)) {
        json(400, { erro: 'Informe bloco e etapa inicial válidos.' }); return true;
      }
      if (corpo.confirmado !== true) { json(400, { erro: 'Confirme explicitamente a solicitação de regeneração (confirmado: true).' }); return true; }
      const resultado = await morph.porta.regenerarBlocoLinha(projeto, bloco, desde);
      const atual = await ler() as { documento?: { versao?: number } } & Record<string, unknown>;
      const invalidacao = persistencia.gravar(canal!, episodio!, projeto, { versao: atual.documento?.versao ?? 0, escopo: 'bloco', alvo: bloco, dependencias: [desde, 'etapas-seguintes-do-bloco', 'timeline', 'montagem'], estado: 'pendente' });
      json(202, { ...atual, resultado, invalidacao, projecoes: PROJECOES });
      return true;
    }
    if (acao === 'invalidacao-vista') {
      json(200, { invalidacao: persistencia.marcarVista(canal!, episodio!) });
      return true;
    }
    if (acao === 'contexto-tars') {
      const clipeId = typeof corpo.clipe === 'string' ? corpo.clipe : '';
      const pergunta = typeof corpo.pergunta === 'string' ? corpo.pergunta.trim() : '';
      if (!clipeId || !pergunta || pergunta.length > 1000) { json(400, { erro: 'Selecione um clipe e escreva um pedido de até 1000 caracteres.' }); return true; }
      if (corpo.confirmado !== true) { json(400, { erro: 'Confirme explicitamente o envio do pedido contextual ao TARS.' }); return true; }
      const linha = await ler() as { documento?: { sequencias?: { clipes: { id: string; nome?: string; tipo?: string; inicio: number; dur: number; origem?: { cena?: number; bloco?: number }; midia?: string }[] }[]; qps?: number } };
      const clipe = linha.documento?.sequencias?.flatMap(s => s.clipes).find(c => c.id === clipeId);
      if (!clipe) { json(404, { erro: 'O clipe selecionado não existe mais; atualize a timeline antes de pedir contexto.' }); return true; }
      const contexto = JSON.stringify({ canal, episodio, projeto, clipe: { id: clipe.id, nome: clipe.nome ?? null, tipo: clipe.tipo ?? null, inicioQuadro: clipe.inicio, duracaoQuadros: clipe.dur, quadrosPorSegundo: linha.documento?.qps ?? 30, cena: clipe.origem?.cena ?? null, bloco: clipe.origem?.bloco ?? null, midia: clipe.midia ?? null } });
      const pedido = await execucao.contextualizar(episodio!, contexto, pergunta);
      json(202, { estado: 'enviado_ao_tars', ...pedido });
      return true;
    }
    json(404, { erro: 'Rota de timeline inexistente.' });
  } catch (erro) {
    if (erro instanceof ArquivosErro) json(erro.status, { erro: erro.message });
    else if (erro instanceof ProducaoErro) json(erro.status, { erro: erro.message, ...(erro.codigo ? { codigo: erro.codigo } : {}) });
    else if (erro instanceof MotorIndisponivel) json(503, { erro: erro.message, codigo: 'MOTOR_INDISPONIVEL' });
    else if (erro instanceof MotorRecusou) json(erro.status, { erro: erro.message });
    else if (erro instanceof EditorRenderErro) json(erro.status, { erro: erro.message, codigo: erro.codigo });
    else if (erro instanceof ExecucaoErro) json(erro.status, { erro: erro.message });
    else if (erro instanceof SyntaxError) json(400, { erro: 'JSON inválido.' });
    else throw erro;
  }
  return true;
}

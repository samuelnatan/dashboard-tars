import type { IncomingMessage } from 'node:http';
import { rotasMorph } from '../../../shared/morph.js';
import type { Morph } from './index.js';
import { lerCorpo } from '../http.js';
import { ArquivosErro, type Arquivos } from './arquivos.js';
import { MotorIndisponivel, MotorRecusou } from './porta.js';

type Resposta = (status: number, dados: unknown) => void;
const OPS = new Set(['mover', 'aparar', 'dividir', 'editar', 'trilha', 'cortar_trecho', 'apagar', 'duplicar']);
const BASE = rotasMorph.timeline;
const PROJECOES = ['storyboard', 'blocos', 'timeline'];

function renderAfetado(op: string, args: Record<string, unknown>): boolean {
  if (['mover', 'aparar', 'dividir', 'cortar_trecho', 'apagar', 'duplicar'].includes(op)) return true;
  if (op === 'editar') return Object.keys(args).some(k => k !== 'clipe' && k !== 'nome');
  if (op === 'trilha') return ['escondida', 'muda', 'abaixa_db', 'apagar', 'ordem', 'criar', 'papel'].includes(String(args.acao));
  return false;
}

const invalidacaoDocumento = (render: boolean) => ({ documento: true, projecoes: PROJECOES, dependencias: render ? ['montagem'] : [], render: render ? 'pendente' : 'nao_afetado' });

/** Ponte segura entre as vistas MORPH e a fonte persistida do motor. Nenhum request do browser chega à porta 4330. */
export async function tratarTimeline(arquivos: Arquivos, morph: Pick<Morph, 'porta'>, req: IncomingMessage, path: string, json: Resposta): Promise<boolean> {
  if (path !== BASE && !path.startsWith(BASE + '/')) return false;
  const partes = path.slice(BASE.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (partes.length < 2 || partes.length > 3) { json(404, { erro: 'Rota de timeline inexistente.' }); return true; }
    const [canal, episodio, acao] = partes;
    const ep = await arquivos.episodio(canal!, episodio!);
    const projeto = ep.motor?.projeto;
    if (!projeto) { json(409, { erro: 'Este episódio não tem um projeto do motor vinculado.', codigo: 'MOTOR_NAO_VINCULADO' }); return true; }
    const ler = async () => morph.porta.lerLinha(projeto);
    if (req.method === 'GET' && !acao) {
      const estado = await ler();
      json(200, { ...(estado as Record<string, unknown>), canal, episodio, projeto });
      return true;
    }
    if (req.method !== 'POST' || !acao) { json(req.method === 'GET' || req.method === 'POST' ? 404 : 405, { erro: 'Rota de timeline inexistente.' }); return true; }
    const corpo = await lerCorpo(req);
    if (acao === 'op') {
      const op = String(corpo.op ?? ''), args = corpo.args;
      if (!OPS.has(op) || !args || typeof args !== 'object' || Array.isArray(args)) { json(400, { erro: 'Operação ou argumentos de timeline inválidos.' }); return true; }
      const argsValidos = args as Record<string, unknown>;
      const resultado = await morph.porta.operarLinha(projeto, op, argsValidos);
      json(200, { ...(await ler() as Record<string, unknown>), resultado, invalidacao: invalidacaoDocumento(renderAfetado(op, argsValidos)) });
      return true;
    }
    if (acao === 'desfazer' || acao === 'refazer') {
      const resultado = await morph.porta.historicoLinha(projeto, acao);
      json(200, { ...(await ler() as Record<string, unknown>), resultado, invalidacao: invalidacaoDocumento(true) });
      return true;
    }
    if (acao === 'regenerar-cena') {
      const cena = Number(corpo.cena);
      if (!Number.isSafeInteger(cena) || cena < 0) { json(400, { erro: 'Informe uma cena válida.' }); return true; }
      const resultado = await morph.porta.regenerarCenaLinha(projeto, cena);
      json(202, { ...(await ler() as Record<string, unknown>), resultado, invalidacao: { escopo: 'cena', cena, dependencias: ['midia-da-cena', 'timeline', 'montagem'], estado: 'pendente' } });
      return true;
    }
    if (acao === 'regenerar-bloco') {
      const bloco = Number(corpo.bloco), desde = String(corpo.desde ?? 'voz');
      if (!Number.isSafeInteger(bloco) || bloco < 1 || !['voz', 'tempos', 'direcao', 'midia', 'legenda'].includes(desde)) {
        json(400, { erro: 'Informe bloco e etapa inicial válidos.' }); return true;
      }
      const resultado = await morph.porta.regenerarBlocoLinha(projeto, bloco, desde);
      json(202, { ...(await ler() as Record<string, unknown>), resultado, invalidacao: { escopo: 'bloco', bloco, desde, dependencias: [desde, 'etapas-seguintes-do-bloco', 'timeline', 'montagem'], estado: 'pendente' } });
      return true;
    }
    json(404, { erro: 'Rota de timeline inexistente.' });
  } catch (erro) {
    if (erro instanceof ArquivosErro) json(erro.status, { erro: erro.message });
    else if (erro instanceof MotorIndisponivel) json(503, { erro: erro.message, codigo: 'MOTOR_INDISPONIVEL' });
    else if (erro instanceof MotorRecusou) json(erro.status, { erro: erro.message });
    else if (erro instanceof SyntaxError) json(400, { erro: 'JSON inválido.' });
    else throw erro;
  }
  return true;
}

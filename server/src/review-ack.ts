import { readFile, realpath } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { EntregaDecisao } from '../../shared/contrato.js';
import { sha256, type RegistroOutbox } from './review-outbox.js';

type Ack = NonNullable<EntregaDecisao['ack']>;
const estados = new Set(['recebido', 'processado', 'rejeitado', 'falhou']);
const data = (valor: unknown): valor is string => typeof valor === 'string' && Number.isFinite(Date.parse(valor));

export async function lerAck(linha: RegistroOutbox, test: boolean, redigir: (texto: string) => string): Promise<Ack | null> {
  if (!linha.registrada_em) return null;
  const file = linha.arquivo.replace(/\.json$/, '.ack.json');
  try {
    if (await realpath(file) !== file || await realpath(dirname(file)) !== dirname(file)) return null;
    const ack = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
    if (ack.contract !== 'decisao-ack' || ack.decision_id !== linha.id || !!ack.test !== test ||
        (ack.decision_sha256 !== undefined && ack.decision_sha256 !== sha256(linha.conteudo)) ||
        !Array.isArray(ack.history) || !Array.isArray(ack.actions) || ack.history[0]?.status !== 'recebido' ||
        ack.history.at(-1)?.status !== ack.status ||
        ack.history.some((item: Ack['history'][number]) => !item || !estados.has(item.status) ||
          !data(item.at) || !Number.isInteger(item.attempt) || item.attempt < 1)) return null;
    const history: Ack['history'] = ack.history.map((item: Ack['history'][number]) => ({
      status: item.status, at: item.at, attempt: item.attempt,
    }));
    if (history[0]?.attempt !== 1 || history.at(-1)?.attempt !== ack.attempt ||
        history.some((item, i) => {
          const anterior = history[i - 1];
          if (!anterior) return false;
          if (Date.parse(item.at) < Date.parse(anterior.at)) return true;
          if (item.status === 'recebido') {
            return !['recebido', 'falhou'].includes(anterior.status) || item.attempt !== anterior.attempt + 1;
          }
          return anterior.status !== 'recebido' || item.attempt !== anterior.attempt;
        })) return null;
    if (ack.status === 'processado' && ack.verification?.result !== 'confere' ||
        ['falhou', 'rejeitado'].includes(ack.status) && (typeof ack.reason !== 'string' || !ack.reason.trim()) ||
        ack.status === 'falhou' && typeof ack.failed_step !== 'string') return null;
    const actions: Ack['actions'] = ack.actions.filter((acao: Ack['actions'][number]) => acao &&
      typeof acao.kind === 'string' && ['ok', 'falhou', 'simulada'].includes(acao.status) && data(acao.at))
      .map((acao: Ack['actions'][number]) => ({
        kind: redigir(acao.kind), status: acao.status, at: acao.at,
        target: typeof acao.target === 'string' ? redigir(acao.target) : undefined,
        ref: typeof acao.ref === 'string' ? redigir(acao.ref) : undefined,
      }));
    return { history, actions, reason: typeof ack.reason === 'string' ? redigir(ack.reason) : undefined,
      failed_step: typeof ack.failed_step === 'string' ? redigir(ack.failed_step) : undefined };
  } catch { return null; }
}

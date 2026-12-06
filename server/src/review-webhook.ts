import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { sha256, type RegistroOutbox, type ResultadoEnvio } from './review-outbox.js';

export async function eventoDecisao(linha: RegistroOutbox, brain: string) {
  const raiz = await realpath(brain);
  const caminho = relative(raiz, linha.arquivo);
  if (isAbsolute(caminho) || caminho === '..' || caminho.startsWith('..' + sep)) throw new Error('Decisão fora da raiz.');
  return { decision_id: linha.id, decision_path: caminho.split(sep).join('/'), decision_sha256: sha256(linha.conteudo) };
}

export async function postarDecisao(url: URL | null, brain: string, linha: RegistroOutbox): Promise<ResultadoEnvio> {
  if (!url) return { result: 'rede', error: 'Webhook sem configuração.' };
  try {
    const evento = await eventoDecisao(linha, brain);
    const resposta = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': linha.id },
      body: JSON.stringify({ event: 'review.decision', ...evento }),
    });
    await resposta.body?.cancel().catch(() => undefined);
    if (resposta.ok) return { result: '2xx', http_status: resposta.status };
    return { result: 'http_erro', http_status: resposta.status, error: `O webhook respondeu HTTP ${resposta.status}.` };
  } catch (error) {
    return error instanceof Error && error.name === 'TimeoutError' ?
      { result: 'timeout', error: 'O webhook excedeu o tempo de resposta.' } :
      { result: 'rede', error: 'Não foi possível conectar ao webhook.' };
  }
}

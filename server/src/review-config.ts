import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseEnv } from 'node:util';

export function webhookReviewRestrito(): boolean {
  const suite = process.env.NODE_TEST_CONTEXT !== undefined;
  const dev = process.argv.includes('--dev');
  const fixture = process.env.PAINEL_REVIEW_TEST === '1';
  const automacaoReal = fixture && process.env.PAINEL_REVIEW_E2E_REAL === '1';
  return suite || dev || fixture && !automacaoReal;
}

export function webhookReviewLocal(url: URL | null): boolean {
  return url?.protocol === 'http:' && url.hostname === '127.0.0.1';
}

export function carregarWebhookReview(): URL | null {
  if (webhookReviewRestrito()) {
    const local = interpretarWebhook(process.env.PAINEL_REVIEW_TEST_WEBHOOK_URL);
    return webhookReviewLocal(local) ? local : null;
  }
  const arquivo = process.env.PAINEL_REVIEW_ENV_FILE ??
    join(process.env.LOCALAPPDATA || homedir(), 'Dashboard-TARS', 'review.env');
  let valor = process.env.ORCA_REVIEW_WEBHOOK_URL;
  if (valor === undefined && isAbsolute(arquivo)) {
    try { valor = parseEnv(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '')).ORCA_REVIEW_WEBHOOK_URL; }
    catch { return null; }
  }
  return interpretarWebhook(valor);
}

function interpretarWebhook(valor?: string): URL | null {
  try {
    const url = new URL(valor ?? '');
    const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1';
    return (url.protocol === 'https:' || loopback) && !url.username && !url.password && !url.hash ? url : null;
  } catch { return null; }
}

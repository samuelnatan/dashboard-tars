import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseEnv } from 'node:util';

export function carregarWebhookReview(): URL | null {
  const arquivo = process.env.PAINEL_REVIEW_ENV_FILE ??
    join(process.env.LOCALAPPDATA || homedir(), 'Dashboard-TARS', 'review.env');
  let valor = process.env.ORCA_REVIEW_WEBHOOK_URL;
  if (valor === undefined && isAbsolute(arquivo)) {
    try { valor = parseEnv(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '')).ORCA_REVIEW_WEBHOOK_URL; }
    catch { return null; }
  }
  try {
    const url = new URL(valor ?? '');
    const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1';
    return (url.protocol === 'https:' || loopback) && !url.username && !url.password && !url.hash ? url : null;
  } catch { return null; }
}

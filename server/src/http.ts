import type { IncomingMessage } from 'node:http';

export class RequisicaoInvalida extends Error {}

export async function lerCorpo(req: IncomingMessage): Promise<Record<string, unknown>> {
  const buffers: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= 65536) buffers.push(chunk);
  }
  if (bytes > 65536) throw new RequisicaoInvalida('Corpo muito grande.');
  const valor = JSON.parse(Buffer.concat(buffers).toString('utf8'));
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
    throw new RequisicaoInvalida('Envie um objeto JSON.');
  }
  return valor;
}

import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../http.js';
import type { ConnectionsVault } from './connections-vault.js';

export const rotasConnections = { base: '/api/settings/connections' } as const;
type Json = (status: number, data: unknown) => void;
export type ProviderTester = (secret: string) => Promise<boolean>;

/** Fish's model listing is a read-only connectivity check. Injected in tests; failures never include provider payloads. */
export const testarFish: ProviderTester = async secret => {
  const response = await fetch('https://api.fish.audio/model?page_size=1', {
    headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000),
  });
  return response.ok;
};

export async function tratarConnections(vault: ConnectionsVault, req: IncomingMessage, path: string, json: Json, tester = testarFish, official: unknown[] = [], legacyConfigured = false, legacyFallback?: string): Promise<boolean> {
  if (path !== rotasConnections.base && !path.startsWith(`${rotasConnections.base}/`)) return false;
  const route = path.slice(rotasConnections.base.length).replace(/^\//, '');
  try {
    if (req.method === 'GET' && !route) { json(200, { ...vault.list(legacyConfigured), official }); return true; }
    if (req.method !== 'POST') { json(405, { erro: 'Método não permitido.' }); return true; }
    const body = await lerCorpo(req);
    const match = /^providers\/([a-z-]+)\/(secret|remove|settings|test)$/.exec(route);
    if (!match) { json(404, { erro: 'Rota inexistente.' }); return true; }
    const [, provider, action] = match;
    if (action === 'secret') await vault.setSecret(provider!, body.secret);
    else if (action === 'remove') await vault.removeSecret(provider!);
    else if (action === 'settings') await vault.update(provider!, body.model, body.scopes);
    else {
      const secret = vault.secretFor(provider!, 'morph-voice', legacyFallback);
      if (!secret) { json(409, { erro: 'Autorize o escopo MORPH Voz antes de testar.' }); return true; }
      let available = false;
      try { available = await tester(secret); } catch { available = false; }
      await vault.recordTest(available);
      json(200, { available, testedAt: vault.list().providers[0]!.lastTestAt });
      return true;
    }
    json(200, { ...vault.list(legacyConfigured), official });
    return true;
  } catch (error) {
    // Never serialize exception text: it may contain user input or provider response data.
    json(400, { erro: error instanceof Error && error.message === 'Invalid provider secret.' ? error.message : 'Não foi possível salvar a conexão.' });
    return true;
  }
}

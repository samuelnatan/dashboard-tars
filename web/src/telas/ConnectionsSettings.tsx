import { useEffect, useState } from 'react';

interface Provider { id: string; displayName: string; configured: boolean; state: string; lastTestAt: string | null; model: string | null; scopes: string[] }
interface Snapshot { providers: Provider[]; official?: { id: string; nome: string; autenticado: boolean | null; estado: string }[] }

/** Settings surface for the existing provider connection foundation. Secret input is cleared after each submission. */
export function ConnectionsSettings() {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [official, setOfficial] = useState<Snapshot['official']>([]);
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  const [scope, setScope] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch('/api/settings/connections', { cache: 'no-store' });
    if (!response.ok) throw new Error('Connections settings are unavailable.');
    const data = await response.json() as Snapshot;
    setOfficial(data.official ?? []);
    const fish = data.providers.find(item => item.id === 'fish') ?? null;
    setProvider(fish); setModel(fish?.model ?? ''); setScope(Boolean(fish?.scopes.includes('morph-voice')));
  }
  useEffect(() => { queueMicrotask(() => { void refresh().catch(() => setMessage('Could not load connection settings.')); }); }, []);

  async function mutate(path: string, body: unknown = {}) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/settings/connections/providers/fish/${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-painel': '1' }, body: JSON.stringify(body),
      });
      const data = await response.json() as Snapshot & { available?: boolean };
      if (!response.ok) throw new Error('Action rejected. Check local Dashboard access and settings.');
      if (path === 'test') setMessage(data.available ? 'Connection test succeeded.' : 'Connection test failed.');
      else setMessage(path === 'remove' ? 'Key removed.' : 'Connection settings saved.');
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Connection action failed.'); }
    finally { setBusy(false); }
  }

  return <section className="tela" aria-labelledby="connections-title">
    <p className="home-eyebrow">SETTINGS</p><h1 id="connections-title">Connections</h1>
    <p>API keys stay on this Windows user profile and are protected with Windows DPAPI.</p>
    <article className="home-card" aria-labelledby="fish-title">
      <header className="home-card-head"><div><p className="home-eyebrow">PROVIDER</p><h2 id="fish-title">{provider?.displayName ?? 'Fish Audio'}</h2></div><span>{provider?.configured ? 'Key stored' : 'Not configured'} · {provider?.state ?? 'not-tested'}</span></header>
      <label>Set or replace API key<input type="password" autoComplete="new-password" value={key} onChange={event => setKey(event.target.value)} /></label>
      <div className="morph-acoes"><button type="button" disabled={busy || !key} onClick={() => { const value = key; setKey(''); void mutate('secret', { secret: value }); }}>Save key</button>
        <button type="button" className="botao-secundario" disabled={busy || !provider?.configured} onClick={() => void mutate('remove')}>Remove key</button></div>
      <label>Preferred model<select value={model || 's3-pro-free'} onChange={event => setModel(event.target.value)}><option value="s3-pro-free">s3-pro-free · documented free tier</option></select></label>
      <label><input type="checkbox" checked={scope} onChange={event => setScope(event.target.checked)} /> Allow MORPH Voice to use this connection</label>
      <div className="morph-acoes"><button type="button" disabled={busy} onClick={() => void mutate('settings', { model: model || null, scopes: scope ? ['morph-voice'] : [] })}>Save settings</button>
        <button type="button" className="botao-secundario" disabled={busy || !scope || !provider?.configured} onClick={() => void mutate('test')}>Test connection</button></div>
      <p role="status">{message}</p>
      <p>Fish test checks provider availability only. Codex, Claude Code, Antigravity and YouTube remain signed in through their existing official flows; their tokens are not copied here.</p>
    </article>
    <article className="home-card" aria-labelledby="official-auth-title">
      <header className="home-card-head"><div><p className="home-eyebrow">EXISTING SIGN-IN</p><h2 id="official-auth-title">Official CLI status</h2></div></header>
      <ul>{official?.map(item => <li key={item.id}>{item.nome}: {item.autenticado === true ? 'authenticated' : item.autenticado === false ? 'not authenticated' : item.estado}</li>)}</ul>
      <p>Status only; Codex, Claude Code and Antigravity credentials remain in their official CLI stores.</p>
    </article>
  </section>;
}

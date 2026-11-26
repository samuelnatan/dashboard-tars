import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarFonteApi } from './api';
import { ErroApi } from './fonte';

const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('fonte da API', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envia escritas com X-Painel e JSON (docs/api.md)', async () => {
    const fetchFalso = vi.fn().mockResolvedValue(resposta(200, { id: 's1' }));
    vi.stubGlobal('fetch', fetchFalso);
    await criarFonteApi().iniciarFoco({ tarefa_id: 't-1', mover_para_em_andamento: true });
    const [url, init] = fetchFalso.mock.calls[0]!;
    expect(url).toBe('/api/foco/iniciar');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'X-Painel': '1', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ tarefa_id: 't-1', mover_para_em_andamento: true });
  });

  it('manda o id da sessão nas ações de foco', async () => {
    const fetchFalso = vi.fn().mockResolvedValue(resposta(200, {}));
    vi.stubGlobal('fetch', fetchFalso);
    await criarFonteApi().acaoFoco('pausar', 's9');
    expect(fetchFalso.mock.calls[0]![0]).toBe('/api/foco/pausar');
    expect(JSON.parse(fetchFalso.mock.calls[0]![1].body)).toEqual({ id: 's9' });
  });

  it('transforma o corpo { erro } em ErroApi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta(409, { erro: 'Já existe uma sessão ativa.' })));
    const promessa = criarFonteApi().iniciarFoco({ tarefa_id: 't' });
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
    await expect(promessa).rejects.toMatchObject({ status: 409, message: 'Já existe uma sessão ativa.' });
  });

  it('abre o SSE a partir do cursor e repassa os eventos', () => {
    const instancias: { url: string; ouvintes: Record<string, (m: MessageEvent) => void>; onopen?: () => void }[] = [];
    class EventSourceFalso {
      ouvintes: Record<string, (m: MessageEvent) => void> = {};
      onopen?: () => void;
      onmessage?: (m: MessageEvent) => void;
      onerror?: () => void;
      constructor(public url: string) {
        instancias.push(this);
      }
      addEventListener(tipo: string, f: (m: MessageEvent) => void) {
        this.ouvintes[tipo] = f;
      }
      close() {}
    }
    vi.stubGlobal('EventSource', EventSourceFalso);
    const eventos: number[] = [];
    const conexoes: string[] = [];
    const fechar = criarFonteApi().assinar(42, (e) => eventos.push(e.id), (c) => conexoes.push(c));
    const es = instancias[0]!;
    expect(es.url).toBe('/api/eventos?desde=42');
    es.onopen?.();
    es.ouvintes['agent.estado']!(new MessageEvent('agent.estado', { data: JSON.stringify({ id: 43, tipo: 'agent.estado' }) }));
    expect(eventos).toEqual([43]);
    expect(conexoes).toEqual(['conectando', 'ao_vivo']);
    fechar();
  });
});

import { useCallback, useEffect, useState } from 'react';
import type { FormatoProducao } from '../../../shared/morph-producao';
import '../estilos/studio-producao.css';

type Canal = { id: string; nome: string; pasta: string };
type Episodio = { episodio: string; titulo: string; schema: string; pasta: string };
type Passo = { id: string; nome: string; situacao: string; portao: boolean; bloqueio: string | null };
type Estado = { videoId: string; canal: string; formato: FormatoProducao; passos: Passo[]; proximo: string | null; sugestao: string | null };
type Dna = { origem: 'morph' | 'legado'; somenteLeitura: boolean; versao: number; hash: string | null; secoes: Record<string, { texto?: string; regras?: string[] }> };
type DnaRoteiro = { dnaVersao: number; dnaHash: string; campos: { caminho: string }[]; prompt: string };

class ErroApi extends Error { constructor(message: string, readonly status: number) { super(message); } }

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(init?.method === 'POST' ? { 'X-Painel': '1' } : {}), ...init?.headers } });
  const body = await r.json().catch(() => ({})) as { erro?: string };
  if (!r.ok) throw new ErroApi(body.erro ?? `Erro ${r.status}`, r.status);
  return body as T;
}

/** Production Studio: seleção de canal/episódio, retomada e leitura explícita do DNA vigente. */
export function StudioProducao() {
  const [canais, setCanais] = useState<Canal[]>([]);
  const [canalId, setCanalId] = useState('');
  const [episodios, setEpisodios] = useState<Episodio[]>([]);
  const [videoId, setVideoId] = useState('');
  const [estado, setEstado] = useState<Estado | null>(null);
  const [dna, setDna] = useState<Dna | null>(null);
  const [dnaRoteiro, setDnaRoteiro] = useState<DnaRoteiro | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const canal = canais.find(c => c.id === canalId);
  const episodio = episodios.find(e => e.episodio === videoId);

  useEffect(() => { void json<{ canais: Canal[] }>('/api/morph/arquivos/canais').then(r => { setCanais(r.canais); if (r.canais.length) setCanalId(r.canais[0]!.id); }).catch(e => setErro(e.message)); }, []);
  useEffect(() => {
    setEpisodios([]); setVideoId(''); setEstado(null); setDna(null); setDnaRoteiro(null);
    if (!canalId) return;
    let ativo = true;
    Promise.all([
      json<{ episodios: Episodio[] }>(`/api/morph/arquivos/canais/${encodeURIComponent(canalId)}/episodios`),
      json<Dna>(`/api/morph/canais/${encodeURIComponent(canalId)}/dna`),
      json<DnaRoteiro>(`/api/morph/canais/${encodeURIComponent(canalId)}/dna/etapas/roteiro/compilar`),
    ]).then(([eps, registro, compilado]) => { if (ativo) { setEpisodios(eps.episodios); setDna(registro); setDnaRoteiro(compilado); } }).catch(e => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [canalId]);
  const carregarEstado = useCallback(async (id = videoId) => {
    if (!canalId || !id) return;
    const s = await json<Estado>(`/api/morph/producao/canais/${encodeURIComponent(canalId)}/videos/${encodeURIComponent(id)}`);
    setEstado(s);
  }, [canalId, videoId]);
  useEffect(() => {
    setEstado(null);
    if (videoId) void carregarEstado().catch(e => { if (!(e instanceof ErroApi && e.status === 404)) setErro(e.message); });
  }, [videoId, carregarEstado]);
  const iniciar = async () => {
    if (!episodio) return;
    setErro(''); setCarregando(true);
    try {
      await json(`/api/morph/producao/canais/${encodeURIComponent(canalId)}/videos/${encodeURIComponent(episodio.episodio)}/iniciar`, { method: 'POST', body: JSON.stringify({ formato: '16:9' }) });
      setVideoId(episodio.episodio);
      await carregarEstado(episodio.episodio);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível abrir a produção.'); }
    finally { setCarregando(false); }
  };

  return <section className="studio-producao" aria-labelledby="studio-titulo">
    <header className="studio-producao__cabecalho"><div><p className="studio-producao__eyebrow">PRODUCTION STUDIO</p><h2 id="studio-titulo">Produções por canal</h2><p>Abra um episódio existente e retome a esteira salva.</p></div><a className="botao botao-secundario" href="#/morph/proveniencia">Proveniência e licenças</a></header>
    {erro && <p className="studio-producao__erro" role="alert">{erro}</p>}
    <div className="studio-producao__selecao">
      <label>Canal<select value={canalId} onChange={e => { setErro(''); setCanalId(e.target.value); }}><option value="">Selecione</option>{canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label>Episódio existente<select value={videoId} onChange={e => { setErro(''); setVideoId(e.target.value); }} disabled={!episodios.length}><option value="">Selecione um episódio</option>{episodios.map(e => <option key={`${e.episodio}:${e.pasta}`} value={e.episodio}>{e.titulo} · {e.episodio}</option>)}</select></label>
    </div>
    {canal && <div className="studio-producao__contexto"><div><strong>{canal.nome}</strong><span>{canal.id} · {episodios.length} episódio(s) · origem {dna?.origem ?? 'carregando'}</span></div><div className="studio-producao__dna"><strong>Channel DNA</strong><span>{dna?.versao ? `v${dna.versao}${dna.hash ? ` · ${dna.hash.slice(0, 12)}` : ''}` : dna?.somenteLeitura ? 'Legado · somente leitura' : 'Sem versão vigente'}</span>{dnaRoteiro && <small>Compilado para roteiro · {dnaRoteiro.campos.length} campo(s): {dnaRoteiro.campos.map(c => c.caminho).slice(0, 3).join(', ') || 'regras editoriais'}.</small>}</div></div>}
    {episodio && <article className="studio-producao__episodio"><div><span className="studio-producao__eyebrow">{episodio.schema}</span><h3>{episodio.titulo}</h3><p>{episodio.episodio} · pasta {episodio.pasta}</p></div><button className="botao botao-primario" type="button" onClick={() => void iniciar()} disabled={carregando}>{carregando ? 'Abrindo…' : estado ? 'Retomar produção' : 'Iniciar produção'}</button></article>}
    {estado && <section className="studio-producao__esteira" aria-label="Estado persistido da produção"><header><div><h3>Esteira · {estado.formato}</h3><p>Produção {estado.videoId} · próximo passo: {estado.proximo ?? 'nenhum'}</p></div><button className="botao botao-secundario" onClick={() => void carregarEstado().catch(e => setErro(e.message))}>Recarregar</button></header><ol>{estado.passos.map(p => <li key={p.id} data-situacao={p.situacao}><span className="studio-producao__estado" aria-hidden="true"/><div><strong>{p.nome}</strong><small>{p.situacao}{p.portao ? ' · portão humano' : ''}{p.bloqueio ? ` · ${p.bloqueio}` : ''}</small></div></li>)}</ol><p className="studio-producao__aviso">{estado.sugestao ?? 'Esteira carregada.'} Nenhuma etapa é executada automaticamente; portões continuam exigindo ação humana.</p></section>}
  </section>;
}

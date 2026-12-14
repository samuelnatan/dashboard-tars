import { useCallback, useEffect, useRef, useState } from 'react';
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
  const geracao = useRef(0);
  const canalRef = useRef(''); const videoRef = useRef('');
  useEffect(() => { canalRef.current = canalId; videoRef.current = videoId; }, [canalId, videoId]);
  const canal = canais.find(c => c.id === canalId);
  const episodio = episodios.find(e => e.episodio === videoId);

  useEffect(() => { void json<{ canais: Canal[] }>('/api/morph/arquivos/canais').then(r => { setCanais(r.canais); if (r.canais.length) setCanalId(r.canais[0]!.id); }).catch(e => setErro(e.message)); }, []);
  useEffect(() => {
    if (!canalId) return;
    let ativo = true;
    Promise.all([
      json<{ episodios: Episodio[] }>(`/api/morph/arquivos/canais/${encodeURIComponent(canalId)}/episodios`),
      json<Dna>(`/api/morph/canais/${encodeURIComponent(canalId)}/dna`),
      json<DnaRoteiro>(`/api/morph/canais/${encodeURIComponent(canalId)}/dna/etapas/roteiro/compilar`),
    ]).then(([eps, registro, compilado]) => { if (ativo) { setEpisodios(eps.episodios); setDna(registro); setDnaRoteiro(compilado); } }).catch(e => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [canalId]);
  // Cada carga de estado recebe uma geração; trocar canal/episódio a invalida (resposta obsoleta é descartada).
  const carregarEstado = useCallback(async (id = videoId, canalAlvo = canalId) => {
    if (!canalAlvo || !id) return;
    const minha = ++geracao.current;
    let s: Estado;
    try { s = await json<Estado>(`/api/morph/producao/canais/${encodeURIComponent(canalAlvo)}/videos/${encodeURIComponent(id)}`); }
    catch (e) { if (minha !== geracao.current) return; throw e; }
    if (minha !== geracao.current || s.videoId !== id) return;
    setEstado(s);
  }, [canalId, videoId]);
  const iniciar = async () => {
    if (!episodio) return;
    const alvoCanal = canalId; const alvoVideo = episodio.episodio;
    setErro(''); setCarregando(true);
    try {
      // Retomada usa o formato persistido; a escolha (padrão 16:9) só vale ao iniciar uma produção nova.
      const formato = estado && estado.videoId === alvoVideo ? estado.formato : '16:9';
      await json(`/api/morph/producao/canais/${encodeURIComponent(alvoCanal)}/videos/${encodeURIComponent(alvoVideo)}/iniciar`, { method: 'POST', body: JSON.stringify({ formato }) });
      if (alvoCanal !== canalRef.current || alvoVideo !== videoRef.current) return;
      await carregarEstado(alvoVideo, alvoCanal);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível abrir a produção.'); }
    finally { setCarregando(false); }
  };

  return <section className="studio-producao" aria-labelledby="studio-titulo">
    <header className="studio-producao__cabecalho"><div><p className="studio-producao__eyebrow">PRODUCTION STUDIO</p><h2 id="studio-titulo">Produções por canal</h2><p>Abra um episódio existente e retome a esteira salva.</p></div><a className="botao botao-secundario" href="#/morph/proveniencia">Proveniência e licenças</a></header>
    {erro && <p className="studio-producao__erro" role="alert">{erro}</p>}
    <div className="studio-producao__selecao">
      <label>Canal<select value={canalId} onChange={e => { geracao.current++; setErro(''); setEpisodios([]); setVideoId(''); setEstado(null); setDna(null); setDnaRoteiro(null); setCanalId(e.target.value); }}><option value="">Selecione</option>{canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label>Episódio existente<select value={videoId} onChange={e => { const id = e.target.value; geracao.current++; setErro(''); setEstado(null); setVideoId(id); if (id) void carregarEstado(id).catch(err => { if (!(err instanceof ErroApi && err.status === 404)) setErro(err.message); }); }} disabled={!episodios.length}><option value="">Selecione um episódio</option>{episodios.map(e => <option key={`${e.episodio}:${e.pasta}`} value={e.episodio}>{e.titulo} · {e.episodio}</option>)}</select></label>
    </div>
    {canal && <div className="studio-producao__contexto"><div><strong>{canal.nome}</strong><span>{canal.id} · {episodios.length} episódio(s) · origem {dna?.origem ?? 'carregando'}</span></div><div className="studio-producao__dna"><strong>Channel DNA</strong><span>{dna?.versao ? `v${dna.versao}${dna.hash ? ` · ${dna.hash.slice(0, 12)}` : ''}` : dna?.somenteLeitura ? 'Legado · somente leitura' : 'Sem versão vigente'}</span>{dnaRoteiro && <small>Compilado para roteiro · {dnaRoteiro.campos.length} campo(s): {dnaRoteiro.campos.map(c => c.caminho).slice(0, 3).join(', ') || 'regras editoriais'}.</small>}</div></div>}
    {episodio && <article className="studio-producao__episodio"><div><span className="studio-producao__eyebrow">{episodio.schema}</span><h3>{episodio.titulo}</h3><p>{episodio.episodio} · pasta {episodio.pasta}</p></div><button className="botao botao-primario" type="button" onClick={() => void iniciar()} disabled={carregando}>{carregando ? 'Abrindo…' : estado ? 'Retomar produção' : 'Iniciar produção'}</button></article>}
    {estado && <section className="studio-producao__esteira" aria-label="Estado persistido da produção"><header><div><h3>Esteira · {estado.formato}</h3><p>Produção {estado.videoId} · próximo passo: {estado.proximo ?? 'nenhum'}</p></div><button className="botao botao-secundario" type="button" onClick={() => void carregarEstado().catch(e => setErro(e.message))}>Recarregar</button></header><ol>{estado.passos.map(p => <li key={p.id} data-situacao={p.situacao}><span className="studio-producao__estado" aria-hidden="true"/><div><strong>{p.nome}</strong><small>{p.situacao}{p.portao ? ' · portão humano' : ''}{p.bloqueio ? ` · ${p.bloqueio}` : ''}</small></div></li>)}</ol><p className="studio-producao__aviso">{estado.sugestao ?? 'Esteira carregada.'} Nenhuma etapa é executada automaticamente; portões continuam exigindo ação humana.</p></section>}
  </section>;
}

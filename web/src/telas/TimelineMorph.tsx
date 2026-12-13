import { useEffect, useMemo, useState } from 'react';
import type { LinhaMorphDocumento } from '../../../shared/morph';
import { rotasMorph } from '../../../shared/morph';
import '../estilos/morph-timeline.css';

interface Canal { id: string; nome: string }
interface Episodio { episodio: string; titulo: string; motor: { projeto: string; caminho: string | null } | null }
interface Erro { erro?: string; codigo?: string }
type Vista = 'storyboard' | 'blocos' | 'timeline';
type Documento = { documento: LinhaMorphDocumento['documento']; duracao: number; pode_desfazer: boolean; pode_refazer: boolean; avisos: string[]; invalidacao?: { render?: string; estado?: string } };
type Clipe = LinhaMorphDocumento['documento']['sequencias'][number]['clipes'][number];
type Trilha = LinhaMorphDocumento['documento']['sequencias'][number]['trilhas'][number];

async function respostaJson<T>(res: Response): Promise<T> {
  const body = await res.json() as T & Erro;
  if (!res.ok) throw new Error(body.erro || `Falha na solicitação (${res.status}).`);
  return body;
}

async function lerCanais(): Promise<Canal[]> {
  const body = await respostaJson<{ canais: Canal[] }>(await fetch('/api/morph/arquivos/canais', { cache: 'no-store' }));
  return body.canais;
}

const segundos = (q: number, qps: number) => `${(q / qps).toFixed(2)} s`;
const cenaDe = (c: Clipe) => typeof c.origem?.cena === 'number' ? c.origem.cena : null;
const blocoDe = (c: Clipe) => typeof c.origem?.bloco === 'number' ? c.origem.bloco : null;

export function TimelineMorph() {
  const [canais, setCanais] = useState<Canal[]>([]);
  const [canal, setCanal] = useState('');
  const [episodios, setEpisodios] = useState<Episodio[]>([]);
  const [episodio, setEpisodio] = useState('');
  const [estado, setEstado] = useState<Documento | null>(null);
  const [vista, setVista] = useState<Vista>('timeline');
  const [selecionado, setSelecionado] = useState('');
  const [snap, setSnap] = useState(true);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let ativo = true;
    void lerCanais().then(lista => { if (ativo) { setCanais(lista); setCanal(lista[0]?.id ?? ''); } }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os canais.'); });
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    if (!canal) return;
    let ativo = true;
    void fetch(`/api/morph/arquivos/canais/${encodeURIComponent(canal)}/episodios`, { cache: 'no-store' })
      .then(res => respostaJson<{ episodios: Episodio[] }>(res))
      .then(body => { if (ativo) { setEstado(null); setErro(''); setEpisodios(body.episodios); setEpisodio(body.episodios[0]?.episodio ?? ''); } })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os episódios.'); });
    return () => { ativo = false; };
  }, [canal]);

  useEffect(() => {
    if (!episodio || !canal) return;
    let ativo = true;
    void fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`, { cache: 'no-store' })
      .then(res => respostaJson<Documento>(res))
      .then(atual => { if (ativo) { setErro(''); setMensagem(''); setEstado(atual); setSelecionado(atual.documento.sequencias[0]?.clipes[0]?.id ?? ''); } })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível abrir a timeline deste episódio.'); });
    return () => { ativo = false; };
  }, [canal, episodio]);

  const sequencia = estado?.documento.sequencias.find(s => s.id === (estado.documento as { aberta?: string }).aberta) ?? estado?.documento.sequencias[0];
  const clipes = useMemo(() => sequencia?.clipes ?? [], [sequencia]);
  const trilhas = sequencia?.trilhas ?? [];
  const clip = clipes.find(c => c.id === selecionado);
  const trilhaSelecionada = trilhas.find(t => t.id === clip?.trilha);
  const qps = estado?.documento.qps ?? 30;
  const duracao = estado?.duracao ?? Math.max(1, ...clipes.map(c => c.inicio + c.dur));
  const ativos = estado?.documento.acervo ?? {};
  const projeccoesBlocos = useMemo(() => {
    const grupos = new Map<string, Clipe[]>();
    for (const c of clipes) {
      const key = blocoDe(c) === null ? 'Sem bloco' : `Bloco ${blocoDe(c)}`;
      grupos.set(key, [...(grupos.get(key) ?? []), c]);
    }
    return [...grupos.entries()];
  }, [clipes]);

  const mutar = async (acao: string, corpo: Record<string, unknown>) => {
    if (!canal || !episodio || ocupado) return;
    setOcupado(true); setErro(''); setMensagem('');
    try {
      const res = await fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/${acao}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: JSON.stringify(corpo),
      });
      const atual = await respostaJson<Documento & { resultado?: { gravando?: boolean; retomou?: boolean }; invalidacao?: { render?: string; estado?: string } }>(res);
      if (atual.documento) setEstado(atual);
      if (acao.startsWith('regenerar-')) setMensagem('Pedido encaminhado ao motor. A regeneração está pendente; acompanhe a etapa antes de editar novamente.');
      else setMensagem('Documento salvo. Storyboard, blocos e timeline foram atualizados a partir da mesma versão.');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar a edição.'); }
    finally { setOcupado(false); }
  };

  const operar = (op: string, args: Record<string, unknown>) => mutar('op', { op, args });
  const editar = (campos: Record<string, unknown>) => clip && operar('editar', { clipe: clip.id, ...campos });
  const mover = (c: Clipe, direcao: -1 | 1) => {
    const passo = snap ? qps : 1;
    const alvo = Math.max(0, c.inicio + direcao * passo);
    return operar('mover', { clipes: [c.id], inicio: alvo });
  };
  const dividir = (c: Clipe, quadro: number) => operar('dividir', { clipe: c.id, quadro });
  const selecionar = (id: string) => setSelecionado(id);
  const pedirRegeracaoCena = async (c: Clipe) => {
    const n = cenaDe(c);
    if (n === null || !window.confirm(`Pedir ao motor para regenerar a mídia da cena ${n + 1}? Isso pode acionar provedores configurados.`)) return;
    await mutar('regenerar-cena', { cena: n });
  };
  const pedirRegeracaoBloco = async (n: number) => {
    if (!window.confirm(`Pedir ao motor para regenerar o bloco ${n} desde voz? Isso pode acionar provedores configurados.`)) return;
    await mutar('regenerar-bloco', { bloco: n, desde: 'voz' });
  };

  return (
    <section className="tela morph-timeline" aria-labelledby="morph-timeline-title">
      <header className="morph-timeline__cabecalho">
        <div><p className="morph-timeline__eyebrow">MORPH Studio · edição sincronizada</p><h1 id="morph-timeline-title">Cenas e timeline</h1>
          <p>Storyboard, blocos e trilhas editam o documento persistido do motor.</p></div>
        <div className="morph-timeline__selecao">
          <label>Canal<select aria-label="Canal" value={canal} onChange={e => setCanal(e.target.value)}><option value="">Selecione</option>{canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
          <label>Episódio<select aria-label="Episódio" value={episodio} onChange={e => setEpisodio(e.target.value)}><option value="">Selecione</option>{episodios.map(e => <option key={`${e.episodio}:${e.motor?.projeto ?? ''}`} value={e.episodio}>{e.titulo}</option>)}</select></label>
        </div>
      </header>

      {erro && <p className="morph-timeline__alerta" role="alert">{erro}</p>}
      {mensagem && <p className="morph-timeline__mensagem" role="status">{mensagem}</p>}
      {!estado && !erro && <p className="morph-timeline__vazio">Selecione um episódio com projeto de motor vinculado para abrir o documento de timeline.</p>}
      {estado && sequencia && <>
        <div className="morph-timeline__barra">
          <div className="morph-timeline__abas" role="tablist" aria-label="Vistas do mesmo documento">
            {(['storyboard', 'blocos', 'timeline'] as Vista[]).map(v => <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => setVista(v)}>{v === 'storyboard' ? 'Storyboard' : v === 'blocos' ? 'Blocos' : 'Timeline'}</button>)}
          </div>
          <div className="morph-timeline__acoes">
            <label className="morph-timeline__snap"><input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} /> Snap · {snap ? '1 s' : '1 quadro'}</label>
            <button type="button" disabled={!estado.pode_desfazer || ocupado} onClick={() => void mutar('desfazer', {})}>Desfazer</button>
            <button type="button" disabled={!estado.pode_refazer || ocupado} onClick={() => void mutar('refazer', {})}>Refazer</button>
          </div>
        </div>

        {vista === 'storyboard' && <div className="morph-timeline__storyboard" aria-label="Projeção storyboard">
          {clipes.filter(c => c.tipo === 'video').sort((a, b) => a.inicio - b.inicio).map((c, i) => <article className={`morph-timeline__cena${c.id === selecionado ? ' is-selected' : ''}`} key={c.id}>
            <button type="button" className="morph-timeline__cena-selecionar" onClick={() => selecionar(c.id)}><span className="morph-timeline__cena-numero">Cena {cenaDe(c) === null ? i + 1 : cenaDe(c)! + 1}</span><strong>{c.nome || 'Cena sem título'}</strong><small>{segundos(c.inicio, qps)} · {segundos(c.dur, qps)}</small></button>
            <button type="button" disabled={ocupado || cenaDe(c) === null} onClick={() => void pedirRegeracaoCena(c)}>Regenerar cena</button>
          </article>)}
        </div>}

        {vista === 'blocos' && <div className="morph-timeline__blocos" aria-label="Projeção por blocos">
          {projeccoesBlocos.map(([nome, itens]) => {
            const n = Number(nome.replace('Bloco ', ''));
            return <article className="morph-timeline__bloco" key={nome}><header><h2>{nome}</h2><span>{itens.length} clipe(s)</span>{Number.isSafeInteger(n) && <button type="button" disabled={ocupado} onClick={() => void pedirRegeracaoBloco(n)}>Regenerar bloco</button>}</header>
              <div>{itens.sort((a, b) => a.inicio - b.inicio).map(c => <button type="button" className={`morph-timeline__item${c.id === selecionado ? ' is-selected' : ''}`} key={c.id} onClick={() => selecionar(c.id)}><strong>{c.nome || c.tipo}</strong><small>{segundos(c.inicio, qps)} · {segundos(c.dur, qps)} · {c.tipo}</small></button>)}</div>
            </article>;
          })}
        </div>}

        {vista === 'timeline' && <div className="morph-timeline__trilhas" aria-label="Projeção multitrilha">
          {trilhas.map(t => <Track key={t.id} trilha={t} clipes={clipes.filter(c => c.trilha === t.id)} duracao={duracao} selecionar={selecionar} selecionado={selecionado} qps={qps} ocupado={ocupado} alterarTrilha={(valor) => void operar('trilha', { acao: 'trancada', trilha: t.id, valor })} />)}
        </div>}

        {clip && <section className="morph-timeline__inspetor" aria-label="Propriedades do clipe selecionado">
          <div className="morph-timeline__inspetor-titulo"><div><p>Clipe selecionado</p><h2>{clip.nome || clip.id}</h2><small>{clip.id} · {trilhaSelecionada?.nome ?? clip.trilha}</small></div><div className="morph-timeline__movimento"><button type="button" disabled={ocupado || trilhaSelecionada?.trancada} onClick={() => void mover(clip, -1)}>Mover −</button><button type="button" disabled={ocupado || trilhaSelecionada?.trancada} onClick={() => void mover(clip, 1)}>Mover +</button></div></div>
          <div className="morph-timeline__campos">
            <label>Nome<input value={clip.nome ?? ''} disabled={ocupado} onChange={e => setEstado(atual => atual ? ({ ...atual, documento: { ...atual.documento, sequencias: atual.documento.sequencias.map(s => ({ ...s, clipes: s.clipes.map(c => c.id === clip.id ? { ...c, nome: e.target.value } : c) })) } }) : atual)} onBlur={e => void editar({ nome: e.currentTarget.value })} /></label>
            <label>Duração (quadros)<input key={`${clip.id}:dur:${clip.dur}`} type="number" min={1} defaultValue={clip.dur} disabled={ocupado || trilhaSelecionada?.trancada} onBlur={e => { const value = Number(e.currentTarget.value); if (value >= 1 && value !== clip.dur) void operar('aparar', { clipe: clip.id, lado: 'dir', quadro: clip.inicio + value }); }} /></label>
            <label>Volume<input type="number" min={0} max={4} step={0.1} value={clip.volume ?? 1} disabled={ocupado || trilhaSelecionada?.trancada} onChange={e => setEstado(atual => atual ? ({ ...atual, documento: { ...atual.documento, sequencias: atual.documento.sequencias.map(s => ({ ...s, clipes: s.clipes.map(c => c.id === clip.id ? { ...c, volume: Number(e.target.value) } : c) })) } }) : atual)} onBlur={e => void editar({ volume: Number(e.currentTarget.value) })} /></label>
            <label>Velocidade<input type="number" min={0.25} max={4} step={0.05} value={clip.velocidade ?? 1} disabled={ocupado || trilhaSelecionada?.trancada} onChange={e => setEstado(atual => atual ? ({ ...atual, documento: { ...atual.documento, sequencias: atual.documento.sequencias.map(s => ({ ...s, clipes: s.clipes.map(c => c.id === clip.id ? { ...c, velocidade: Number(e.target.value) } : c) })) } }) : atual)} onBlur={e => void editar({ velocidade: Number(e.currentTarget.value) })} /></label>
            <label>Fade de entrada (quadros)<input key={`${clip.id}:fade-in:${clip.fade_in ?? 0}`} type="number" min={0} max={clip.dur} defaultValue={clip.fade_in ?? 0} disabled={ocupado || trilhaSelecionada?.trancada} onBlur={e => void editar({ fade_in: Number(e.currentTarget.value) })} /></label>
            <label>Fade de saída (quadros)<input key={`${clip.id}:fade-out:${clip.fade_out ?? 0}`} type="number" min={0} max={clip.dur} defaultValue={clip.fade_out ?? 0} disabled={ocupado || trilhaSelecionada?.trancada} onBlur={e => void editar({ fade_out: Number(e.currentTarget.value) })} /></label>
            <label>Mídia<select value={clip.midia ?? ''} disabled={ocupado || trilhaSelecionada?.trancada} onChange={e => void editar({ midia: e.target.value })}><option value="">Sem mídia</option>{Object.entries(ativos).filter(([, m]) => m.tipo === clip.tipo || (clip.tipo === 'som' && m.tipo === 'audio')).map(([id, m]) => <option value={id} key={id}>{id}{m.caminho ? ` · ${m.caminho}` : ''}</option>)}</select></label>
            <label>Cena / bloco<input value={`${cenaDe(clip) === null ? '—' : cenaDe(clip)! + 1} / ${blocoDe(clip) ?? '—'}`} readOnly /></label>
          </div>
          <div className="morph-timeline__inspetor-acoes"><label>Cortar no quadro<input aria-label="Cortar no quadro" type="number" min={clip.inicio + 1} max={clip.inicio + clip.dur - 1} defaultValue={clip.inicio + Math.max(1, Math.floor(clip.dur / 2))} key={`${clip.id}:${clip.inicio}:${clip.dur}`} /></label>
            <button type="button" disabled={ocupado || trilhaSelecionada?.trancada || clip.dur < 2} onClick={e => { const input = e.currentTarget.parentElement?.querySelector('input'); if (input) void dividir(clip, Number(input.value)); }}>Cortar clipe</button>
          </div>
        </section>}

        <footer className="morph-timeline__rodape"><span>Documento v{estado.documento.versao} · {clipes.length} clipe(s) · {segundos(duracao, qps)}</span><span>{estado.documento.editavel ? 'Editável' : 'Somente leitura'}</span></footer>
      </>}
    </section>
  );
}

function Track({ trilha, clipes, duracao, selecionar, selecionado, qps, ocupado, alterarTrilha }: { trilha: Trilha; clipes: Clipe[]; duracao: number; selecionar: (id: string) => void; selecionado: string; qps: number; ocupado: boolean; alterarTrilha: (valor: boolean) => void }) {
  return <section className="morph-timeline__trilha"><header><div><strong>{trilha.nome}</strong><small>{trilha.tipo} · {clipes.length} clipe(s)</small></div><button type="button" aria-pressed={Boolean(trilha.trancada)} disabled={ocupado} onClick={() => alterarTrilha(!trilha.trancada)}>{trilha.trancada ? 'Destrancar trilha' : 'Trancar trilha'}</button></header>
    <div className="morph-timeline__linha" style={{ minWidth: `${Math.max(100, duracao / qps * 28)}%` }}>{clipes.map(c => <button type="button" key={c.id} className={`morph-timeline__clip${c.id === selecionado ? ' is-selected' : ''}`} style={{ left: `${c.inicio / Math.max(1, duracao) * 100}%`, width: `${Math.max(1.6, c.dur / Math.max(1, duracao) * 100)}%` }} onClick={() => selecionar(c.id)} title={`${c.nome || c.id}: ${segundos(c.inicio, qps)} · ${segundos(c.dur, qps)}`}><strong>{c.nome || c.tipo}</strong><small>{segundos(c.dur, qps)}</small></button>)}</div>
  </section>;
}

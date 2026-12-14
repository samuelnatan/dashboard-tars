import { useEffect, useMemo, useRef, useState } from 'react';
import type { EditorRenderSnapshot, LinhaMorphDocumento } from '../../../shared/morph';
import { rotasMorph } from '../../../shared/morph';
import { caminhoAssetEditorValido, vincularAcervoAoManifesto } from '../../../shared/morph-editor-paths';
import { apararQuadros, deslocamentoSemColisao, imantarQuadro } from '../lib/morphTimelineGestures';
import { publicarReferencias } from '../lib/chatContexto';
import type { ReferenciaChat } from '../../../shared/morph-chat';
import '../estilos/morph-timeline.css';

interface Canal { id: string; nome: string }
interface Episodio { episodio: string; titulo: string; motor: { projeto: string; caminho: string | null } | null }
interface Erro { erro?: string; codigo?: string }
type Vista = 'storyboard' | 'blocos' | 'timeline';
type Invalidacao = { versao: number; escopo: 'documento' | 'cena' | 'bloco'; alvo?: number; dependencias: string[]; estado: 'pendente' | 'nao_afetado'; vistoEm: string | null; atualizadoEm: string } | null;
type Documento = { documento: LinhaMorphDocumento['documento'] & { somente_leitura?: boolean }; duracao: number; pode_desfazer: boolean; pode_refazer: boolean; avisos: string[]; projeto?: string; invalidacao?: Invalidacao; itemTars?: number | null; regeneracao?: { cenas: number[]; blocosProntos: number[]; desdeBloco: string[] } };
type Clipe = LinhaMorphDocumento['documento']['sequencias'][number]['clipes'][number];
type Trilha = LinhaMorphDocumento['documento']['sequencias'][number]['trilhas'][number];
type EditorJob = { id: string; estado: string; progresso: number; mensagem: string | null; erro: string | null };
type EditorJobStatus = { job: EditorJob; stale: boolean; recebido: { sha256: string; bytes: number } | null; previsualizacaoUrl: string | null };
type ExternalPreview = { enabled: true; current: { productionId: string; projectId: string; revisionId: string; revisionHash: string; snapshotHash: string }; registration: {
  id: string; sha256: string; bytes: number; relativePath: string; label: string; state: 'scratch_preview_externo';
} | null; stale: boolean; playbackUrl: string | null; state: 'scratch_preview_externo' | null; label: string };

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
const canonico = (v: unknown): string => JSON.stringify(ordenar(v));
function ordenar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, item]) => [k, ordenar(item)]));
  return v;
}
async function hashSnapshot(snapshot: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonico(snapshot)));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function caminhoRelativoSeguro(value: unknown): string {
  if (typeof value !== 'string' || !value || /^[A-Za-z]:/.test(value) || value.startsWith('/') || value.includes('\\')) throw new Error('O manifesto contém caminho de asset absoluto ou inválido.');
  if (!caminhoAssetEditorValido(value)) throw new Error('O caminho do asset não é relativo ao projeto MORPH.');
  return value;
}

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
  const ocupadoRef = useRef(false);
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [pedidoTars, setPedidoTars] = useState('');
  const [quadroCorte, setQuadroCorte] = useState<number | null>(null);
  const [editorJobId, setEditorJobId] = useState('');
  const [editorJob, setEditorJob] = useState<EditorJobStatus | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const [externalPreview, setExternalPreview] = useState<ExternalPreview | null>(null);
  const [externalPreviewKey, setExternalPreviewKey] = useState('');
  const [externalPath, setExternalPath] = useState('');
  const [externalSha, setExternalSha] = useState('');
  const [externalBytes, setExternalBytes] = useState('');
  const [externalBusy, setExternalBusy] = useState(false);
  const [externalError, setExternalError] = useState('');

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
      .then(body => { if (ativo) { setEstado(null); setErro(''); setEditorJobId(''); setEditorJob(null); setEpisodios(body.episodios); setEpisodio(body.episodios[0]?.episodio ?? ''); } })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os episódios.'); });
    return () => { ativo = false; };
  }, [canal]);

  useEffect(() => {
    if (!episodio || !canal) return;
    let ativo = true;
    void fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`, { cache: 'no-store' })
      .then(res => respostaJson<Documento>(res))
      .then(atual => { if (ativo) { setErro(''); setMensagem(''); setEditorJobId(''); setEditorJob(null); setEstado(atual); setSelecionado(atual.documento.sequencias[0]?.clipes[0]?.id ?? ''); } })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível abrir a timeline deste episódio.'); });
    return () => { ativo = false; };
  }, [canal, episodio]);

  useEffect(() => {
    if (!episodio || !canal) return;
    let ativo = true;
    const base = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/external-preview`;
    void fetch(base, { cache: 'no-store' }).then(async res => {
      if (res.status === 404) return null;
      return respostaJson<ExternalPreview>(res);
    }).then(data => { if (ativo) { setExternalPreview(data); setExternalPreviewKey(`${canal}/${episodio}`); setExternalError(''); } })
      .catch(e => { if (ativo) setExternalError(e instanceof Error ? e.message : 'Não foi possível consultar a prévia externa.'); });
    return () => { ativo = false; };
  }, [canal, episodio]);

  useEffect(() => {
    if (!editorJobId || !canal || !episodio) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const consultar = async () => {
      try {
        const base = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/editor-jobs/${encodeURIComponent(editorJobId)}`;
        const atual = await respostaJson<EditorJobStatus>(await fetch(base, { cache: 'no-store' }));
        if (!ativo) return;
        setEditorJob(atual);
        const terminal = atual.stale || ['falhou', 'cancelado'].includes(atual.job.estado) || (atual.job.estado === 'concluido' && Boolean(atual.recebido));
        if (!terminal) timer = setTimeout(() => { void consultar(); }, 1200);
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível consultar a fila do preview MORPH.');
      }
    };
    void consultar();
    return () => { ativo = false; if (timer) clearTimeout(timer); };
  }, [canal, episodio, editorJobId]);

  const sequencia = estado?.documento.sequencias.find(s => s.id === (estado.documento as { aberta?: string }).aberta) ?? estado?.documento.sequencias[0];
  const clipes = useMemo(() => sequencia?.clipes ?? [], [sequencia]);
  const trilhas = sequencia?.trilhas ?? [];
  const clip = clipes.find(c => c.id === selecionado);
  const trilhaSelecionada = trilhas.find(t => t.id === clip?.trilha);
  const qps = estado?.documento.qps ?? 30;
  const duracao = estado?.duracao ?? Math.max(1, ...clipes.map(c => c.inicio + c.dur));
  const ativos = estado?.documento.acervo ?? {};

  // Oferece ao Chat TARS o contexto desta tela; só o que a pessoa marcar no chat é enviado.
  useEffect(() => {
    const refs: ReferenciaChat[] = [];
    if (canal) refs.push({ tipo: 'canal', valor: canal, rotulo: canais.find(c => c.id === canal)?.nome });
    if (episodio) refs.push({ tipo: 'video', valor: episodio });
    if (estado?.itemTars) refs.push({ tipo: 'item', valor: String(estado.itemTars) });
    if (clip) {
      refs.push({ tipo: 'clipe', valor: clip.id, rotulo: clip.nome || undefined });
      const cena = cenaDe(clip); const bloco = blocoDe(clip);
      if (cena !== null) refs.push({ tipo: 'cena', valor: String(cena) });
      if (bloco !== null) refs.push({ tipo: 'bloco', valor: String(bloco) });
      const seg = clip.inicio / qps;
      refs.push({ tipo: 'timecode', valor: `${String(Math.floor(seg / 60)).padStart(2, '0')}:${seg % 60 < 10 ? '0' : ''}${(seg % 60).toFixed(3)}`, rotulo: 'início do clipe' });
    }
    return publicarReferencias('timeline-morph', refs);
  }, [canal, canais, episodio, estado?.itemTars, clip, qps]);
  const projeccoesBlocos = useMemo(() => {
    const grupos = new Map<string, Clipe[]>();
    for (const c of clipes) {
      const key = blocoDe(c) === null ? 'Sem bloco' : `Bloco ${blocoDe(c)}`;
      grupos.set(key, [...(grupos.get(key) ?? []), c]);
    }
    return [...grupos.entries()];
  }, [clipes]);

  const recarregar = async (erroPersistente = '') => {
    if (!canal || !episodio) return;
    try {
      const atual = await respostaJson<Documento>(await fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`, { cache: 'no-store' }));
      setEstado(atual); setRascunhos({}); setErro(erroPersistente);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível recarregar o documento.'); }
  };

  const registrarPreviewExterno = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!externalPreview || !canal || !episodio) return;
    setExternalBusy(true); setExternalError('');
    try {
      const base = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/external-preview`;
      await respostaJson(await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' },
        body: JSON.stringify({ ...externalPreview.current, relativePath: externalPath, sha256: externalSha.trim().toLowerCase(), bytes: Number(externalBytes) }) }));
      setExternalPreview(await respostaJson<ExternalPreview>(await fetch(base, { cache: 'no-store' })));
    } catch (e) { setExternalError(e instanceof Error ? e.message : 'Não foi possível registrar o arquivo scratch.'); }
    finally { setExternalBusy(false); }
  };

  const filaMutacoes = useRef<Promise<void>>(Promise.resolve());
  const mutar = (acao: string, corpo: Record<string, unknown>): Promise<void> => {
    if (!canal || !episodio) return Promise.resolve();
    const executar = async () => {
      ocupadoRef.current = true; setOcupado(true); setErro(''); setMensagem('');
      if (['op', 'desfazer', 'refazer', 'regenerar-cena', 'regenerar-bloco'].includes(acao) && externalPreview?.registration) {
        setExternalPreview(prev => prev ? { ...prev, stale: true, playbackUrl: null } : prev);
      }
      if (['op', 'desfazer', 'refazer'].includes(acao) && editorJob) {
        setEditorJob(prev => prev ? { ...prev, stale: true, previsualizacaoUrl: null } : prev);
        if (['pendente', 'executando'].includes(editorJob.job.estado)) void cancelarEditor();
      }
      try {
        const res = await fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/${acao}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: JSON.stringify(corpo),
        });
        const atual = await respostaJson<Documento & { item?: number; resultado?: { gravando?: boolean; retomou?: boolean } }>(res);
        if (atual.documento) setEstado(atual);
        if (externalPreview?.registration) {
          const previewRoute = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/external-preview`;
          void fetch(previewRoute, { cache: 'no-store' }).then(r => r.status === 404 ? null : respostaJson<ExternalPreview>(r))
            .then(preview => { setExternalPreview(preview); setExternalPreviewKey(`${canal}/${episodio}`); });
        }
        if (atual.invalidacao !== undefined) setEstado(prev => prev ? { ...prev, invalidacao: atual.invalidacao } : prev);
        setRascunhos({});
        if (acao === 'contexto-tars') setMensagem(`Pedido enviado ao TARS no Item #${atual.item ?? ''}.`);
        else if (acao.startsWith('regenerar-')) setMensagem('Pedido encaminhado ao motor; dependências pendentes registradas.');
        else setMensagem('Documento salvo. Storyboard, blocos e timeline foram atualizados a partir da mesma versão.');
      } catch (e) {
        setRascunhos({});
        const mensagemErro = e instanceof Error ? e.message : 'Não foi possível salvar a edição.';
        await recarregar(mensagemErro);
      } finally { ocupadoRef.current = false; setOcupado(false); }
    };
    const proxima = filaMutacoes.current.then(executar, executar);
    filaMutacoes.current = proxima.catch(() => undefined);
    return proxima;
  };
  const operar = (op: string, args: Record<string, unknown>) => mutar('op', { op, args });
  const editar = (campos: Record<string, unknown>) => clip && operar('editar', { clipe: clip.id, ...campos });
  const valorRascunho = (chave: string, atual: string | number) => rascunhos[`${clip?.id}:${chave}`] ?? String(atual);
  const mudarRascunho = (chave: string, valor: string) => setRascunhos(atual => ({ ...atual, [`${clip?.id}:${chave}`]: valor }));
  const enfileirarEditor = async (operacao: EditorRenderSnapshot['operation'], sceneIds: string[] = []) => {
    if (!canal || !episodio || !estado?.projeto || ocupadoRef.current || editorBusy) return;
    setEditorBusy(true); setErro(''); setMensagem(''); setEditorJobId(''); setEditorJob(null);
    try {
      const baseRevisoes = `/api/morph/revisoes/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`;
      const episodioInfo = await respostaJson<{ ativos: { id: string; sha256: string; caminho: string | null }[] }>(await fetch(`/api/morph/arquivos/canais/${encodeURIComponent(canal)}/episodios/${encodeURIComponent(episodio)}`, { cache: 'no-store' }));
      const porId = new Map(episodioInfo.ativos.map(a => [a.id, a]));
      const acervo = estado.documento.acervo ?? {};
      const assets = Object.entries(acervo).map(([id, media]) => {
        const ativo = porId.get(id);
        if (!ativo || !/^[a-f0-9]{64}$/.test(ativo.sha256)) throw new Error(`Asset ${id} nao esta ligado por SHA ao manifesto OCE-67 atual.`);
        const relativePath = caminhoRelativoSeguro(media.caminho);
        if (typeof media.sha256 === 'string' && media.sha256.toLowerCase() !== ativo.sha256) throw new Error(`SHA do asset ${id} diverge entre o documento e OCE-67.`);
        return { id, sha256: ativo.sha256, relativePath };
      });
      const timeline = { ...structuredClone(estado.documento), ativos: assets.map(a => ({ id: a.id, sha256: a.sha256, papel: null })) };
      const divergencia = vincularAcervoAoManifesto(timeline, assets);
      if (divergencia) throw new Error(`O acervo nao confere com o manifesto OCE-67: ${divergencia}`);
      const rascunho = await respostaJson<{ rascunho: { seq: number; timeline: Record<string, unknown> } | null }>(await fetch(`${baseRevisoes}/rascunho`, { cache: 'no-store' }));
      if (rascunho.rascunho && canonico(rascunho.rascunho.timeline) !== canonico(timeline)) throw new Error('Ha um rascunho OCE-67 diferente; ele foi preservado. Reabra ou reconcilie esse rascunho antes do preview.');
      const fingerprint = await hashSnapshot({ projectId: estado.projeto, operation: operacao, sceneIds, profile: '480p', snapshot: timeline, assets } as Omit<EditorRenderSnapshot, 'inputHash' | 'revisionId' | 'operationId'> & Partial<Pick<EditorRenderSnapshot, 'revisionId' | 'operationId'>>);
      const retryKey = `morph-editor-retry:${canal}:${episodio}`;
      let editor: EditorRenderSnapshot | null = null;
      try {
        const pending = JSON.parse(sessionStorage.getItem(retryKey) ?? 'null') as { fingerprint?: string; editor?: EditorRenderSnapshot } | null;
        if (pending?.fingerprint === fingerprint && pending.editor) editor = pending.editor;
      } catch { sessionStorage.removeItem(retryKey); }
      if (!editor) {
        if (!rascunho.rascunho) await respostaJson(await fetch(`${baseRevisoes}/rascunho/autosave`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: JSON.stringify({ seq: 0, timeline }),
        }));
        const salvo = await respostaJson<{ revisao: { id: string; hash: string } }>(await fetch(`${baseRevisoes}/revisoes`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' },
          body: JSON.stringify({ origem: 'MANUAL', nota: 'Snapshot MORPH para preview/regeneracao', preservarRascunho: true }),
        }));
        const unsigned: Omit<EditorRenderSnapshot, 'inputHash'> = {
          projectId: estado.projeto, revisionId: salvo.revisao.id, operationId: crypto.randomUUID(), operation: operacao, sceneIds, profile: '480p',
          snapshot: { ...timeline, revisionHash: salvo.revisao.hash }, assets,
        };
        editor = { ...unsigned, inputHash: await hashSnapshot(unsigned) };
      }
      const baseJobs = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/editor-jobs`;
      sessionStorage.setItem(retryKey, JSON.stringify({ fingerprint, editor }));
      const criado = await respostaJson<{ job: EditorJob; reaproveitado: boolean }>(await fetch(baseJobs, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: JSON.stringify({ editor }),
      }));
      sessionStorage.removeItem(retryKey);
      setEditorJobId(criado.job.id);
      setEditorJob({ job: criado.job, stale: false, recebido: null, previsualizacaoUrl: null });
      setMensagem(criado.reaproveitado ? 'Pedido idempotente retomado na Render Farm.' : 'Preview enfileirado; o rascunho OCE-67 foi mantido.');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Nao foi possivel salvar o snapshot OCE-67 e enfileirar.'); }
    finally { setEditorBusy(false); }
  };
  const cancelarEditor = async () => {
    if (!editorJobId || !canal || !episodio) return;
    try {
      const base = `${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/editor-jobs/${encodeURIComponent(editorJobId)}`;
      const atual = await respostaJson<{ job: EditorJob }>(await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: '{}' }));
      setEditorJob(prev => prev ? { ...prev, job: atual.job } : prev);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Nao foi possivel cancelar o job editor.'); }
  };
  const mover = (c: Clipe, direcao: -1 | 1) => {
    const passo = snap ? qps : 1;
    const alvo = Math.max(0, c.inicio + direcao * passo);
    return operar('mover', { clipes: [c.id], inicio: alvo });
  };
  const dividir = (c: Clipe, quadro: number) => operar('dividir', { clipe: c.id, quadro });
  const selecionar = (id: string) => { setSelecionado(id); setRascunhos({}); setPedidoTars(''); setQuadroCorte(null); };
  const pedirRegeracaoCena = async (c: Clipe) => {
    const n = cenaDe(c);
    if (n === null || !estado?.regeneracao?.cenas.includes(n) || !window.confirm(`Pedir ao motor para regenerar a mídia da cena ${n + 1}? Isso pode acionar provedores configurados.`)) return;
    await enfileirarEditor('regenerate_scene', [String(n)]);
  };
  const pedirRegeracaoBloco = async (n: number, desde: string) => {
    if (!estado?.regeneracao?.blocosProntos.includes(n) || !window.confirm(`Pedir ao motor para refazer o bloco ${n} desde ${desde}? Isso pode acionar provedores configurados.`)) return;
    await mutar('regenerar-bloco', { bloco: n, desde, confirmado: true });
  };
  const pedirContextoTars = async () => {
    if (!clip || !pedidoTars.trim() || !window.confirm('Enviar o clipe selecionado e o pedido ao TARS no Item deste vídeo?')) return;
    await mutar('contexto-tars', { clipe: clip.id, pergunta: pedidoTars.trim(), confirmado: true });
  };
  const consumirInvalidacao = async () => {
    if (!canal || !episodio || ocupadoRef.current) return;
    ocupadoRef.current = true; setOcupado(true);
    try {
      const atual = await respostaJson<{ invalidacao: Invalidacao }>(await fetch(`${rotasMorph.timeline}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/invalidacao-vista`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' }, body: '{}',
      }));
      setEstado(prev => prev ? { ...prev, invalidacao: atual.invalidacao } : prev);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível registrar a invalidação como vista.'); }
    finally { ocupadoRef.current = false; setOcupado(false); }
  };
  const invalidacao = estado?.invalidacao ?? null;
  const somenteLeitura = Boolean(estado && (!estado.documento.editavel || estado.documento.somente_leitura));
  const podeEditar = Boolean(estado && !somenteLeitura && !ocupado && !trilhaSelecionada?.trancada);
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

      {erro && <div className="morph-timeline__alerta"><p role="alert">{erro}</p><button type="button" disabled={ocupado} onClick={() => void recarregar()}>Recarregar documento</button></div>}
      {mensagem && <p className="morph-timeline__mensagem" role="status">{mensagem}</p>}
      {editorJob && <section className="morph-timeline__invalidacao" aria-label="Estado do preview MORPH">
        <div><strong>{editorJob.stale ? 'Preview obsoleto descartado' : `Render Farm · ${editorJob.job.estado}`}</strong>
          <span>Job {editorJob.job.id} · {Math.round(editorJob.job.progresso * 100)}%</span>
          {editorJob.job.mensagem && <span>{editorJob.job.mensagem}</span>}
          {editorJob.job.erro && <span role="alert">{editorJob.job.erro}</span>}
          {!editorJob.stale && <progress max={1} value={editorJob.job.progresso} aria-label="Progresso do preview" />}
        </div>
        {['pendente', 'executando'].includes(editorJob.job.estado) && <button type="button" onClick={() => void cancelarEditor()}>Cancelar preview</button>}
        {!editorJob.stale && editorJob.recebido && editorJob.previsualizacaoUrl && <video controls playsInline preload="metadata" src={editorJob.previsualizacaoUrl} aria-label="Preview MORPH com áudio" />}
      </section>}
      {externalPreview && externalPreview.current && externalPreviewKey === `${canal}/${episodio}` && <section className="morph-timeline__preview-externo" aria-label="Prévia FFmpeg externa scratch">
        <header><div><p className="morph-timeline__eyebrow">Scratch/validação</p><h2>Prévia FFmpeg externa</h2>
          <p>{externalPreview.label}</p></div><span className="morph-timeline__estado-externo">{externalPreview.stale ? 'Revisão desatualizada · sem playback' : externalPreview.state ?? 'Arquivo ainda não registrado'}</span></header>
        <p>OCE-67 {externalPreview.current.revisionId} · revisão {externalPreview.current.revisionHash} · snapshot {externalPreview.current.snapshotHash}</p>
        {externalPreview.registration && !externalPreview.stale && externalPreview.playbackUrl && <>
          <p>SHA-256 {externalPreview.registration.sha256} · {externalPreview.registration.bytes} bytes · {externalPreview.registration.relativePath}</p>
          <video controls playsInline preload="metadata" src={externalPreview.playbackUrl} aria-label="Prévia FFmpeg externa scratch com áudio" />
        </>}
        {externalPreview.stale && <p role="status">Esta prévia ficou obsoleta e não será reproduzida.</p>}
        {(!externalPreview.registration || externalPreview.stale) && <details><summary>Registrar arquivo MP4 existente neste projeto scratch</summary>
          <form className="morph-timeline__preview-externo-form" onSubmit={event => void registrarPreviewExterno(event)}>
            <label>Caminho relativo ao projeto<input required value={externalPath} onChange={e => setExternalPath(e.target.value)} placeholder="render/preview-480p.mp4" /></label>
            <label>SHA-256<input required pattern="[a-fA-F0-9]{64}" value={externalSha} onChange={e => setExternalSha(e.target.value)} /></label>
            <label>Tamanho em bytes<input required type="number" min={12} max={67108864} value={externalBytes} onChange={e => setExternalBytes(e.target.value)} /></label>
            <button type="submit" disabled={externalBusy}>{externalBusy ? 'Validando arquivo…' : 'Validar e registrar prévia scratch'}</button>
          </form>
        </details>}
        {externalError && <p role="alert">{externalError}</p>}
      </section>}
      {estado && invalidacao && <aside className={`morph-timeline__invalidacao is-${invalidacao.estado}`} aria-label="Estado das dependências">
        <div><strong>{invalidacao.estado === 'pendente' ? 'Dependências pendentes' : 'Nenhuma dependência de montagem afetada'}</strong><span>Documento v{invalidacao.versao} · {invalidacao.escopo}{invalidacao.alvo === undefined ? '' : ` ${invalidacao.alvo + (invalidacao.escopo === 'cena' ? 1 : 0)}`}</span>
          {invalidacao.dependencias.length > 0 && <span>Requer atualização: {invalidacao.dependencias.join(', ')}</span>}
          <small>Registrado em {new Date(invalidacao.atualizadoEm).toLocaleString()}</small>
        </div>
        {!invalidacao.vistoEm && <button type="button" disabled={ocupado} onClick={() => void consumirInvalidacao()}>Marcar como visto</button>}
        {invalidacao.vistoEm && <span>Visto em {new Date(invalidacao.vistoEm).toLocaleString()}</span>}
      </aside>}
      {!estado && !erro && <p className="morph-timeline__vazio">Selecione um episódio com projeto de motor vinculado para abrir o documento de timeline.</p>}
      {estado && sequencia && <>
        <div className="morph-timeline__barra">
          <div className="morph-timeline__abas" role="tablist" aria-label="Vistas do mesmo documento">
            {(['storyboard', 'blocos', 'timeline'] as Vista[]).map(v => <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => setVista(v)}>{v === 'storyboard' ? 'Storyboard' : v === 'blocos' ? 'Blocos' : 'Timeline'}</button>)}
          </div>
          <div className="morph-timeline__acoes">
            <label className="morph-timeline__snap"><input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} /> Snap · {snap ? '1 s' : '1 quadro'}</label>
            <button type="button" disabled={ocupado || editorBusy || somenteLeitura || !estado.projeto} onClick={() => void enfileirarEditor('preview')}>Gerar preview 480p</button>
            <button type="button" disabled={!estado.pode_desfazer || ocupado || somenteLeitura} onClick={() => void mutar('desfazer', {})}>Desfazer</button>
            <button type="button" disabled={!estado.pode_refazer || ocupado || somenteLeitura} onClick={() => void mutar('refazer', {})}>Refazer</button>
          </div>
        </div>

        {vista === 'storyboard' && <div className="morph-timeline__storyboard" aria-label="Projeção storyboard">
          {clipes.filter(c => c.tipo === 'video').sort((a, b) => a.inicio - b.inicio).map((c, i) => <article className={`morph-timeline__cena${c.id === selecionado ? ' is-selected' : ''}`} key={c.id}>
            <button type="button" className="morph-timeline__cena-selecionar" onClick={() => selecionar(c.id)}><span className="morph-timeline__cena-numero">Cena {cenaDe(c) === null ? i + 1 : cenaDe(c)! + 1}</span><strong>{c.nome || 'Cena sem título'}</strong><small>{segundos(c.inicio, qps)} · {segundos(c.dur, qps)}</small></button>
            <button type="button" disabled={ocupado || somenteLeitura || cenaDe(c) === null || !estado.regeneracao?.cenas.includes(cenaDe(c)!)} onClick={() => void pedirRegeracaoCena(c)}>Regenerar cena</button>
          </article>)}
        </div>}

        {vista === 'blocos' && <div className="morph-timeline__blocos" aria-label="Projeção por blocos">
          {projeccoesBlocos.map(([nome, itens]) => {
            const n = Number(nome.replace('Bloco ', ''));
            return <article className="morph-timeline__bloco" key={nome}><header><h2>{nome}</h2><span>{itens.length} clipe(s)</span>{Number.isSafeInteger(n) && <button type="button" disabled={ocupado || somenteLeitura || !estado.regeneracao?.blocosProntos.includes(n)} onClick={() => void pedirRegeracaoBloco(n, 'voz')}>Regenerar bloco desde voz</button>}</header>
              <div>{itens.sort((a, b) => a.inicio - b.inicio).map(c => <button type="button" className={`morph-timeline__item${c.id === selecionado ? ' is-selected' : ''}`} key={c.id} onClick={() => selecionar(c.id)}><strong>{c.nome || c.tipo}</strong><small>{segundos(c.inicio, qps)} · {segundos(c.dur, qps)} · {c.tipo}</small></button>)}</div>
            </article>;
          })}
        </div>}

        {vista === 'timeline' && <div className="morph-timeline__trilhas" aria-label="Projeção multitrilha">
          {trilhas.map(t => <Track key={t.id} trilha={t} clipes={clipes.filter(c => c.trilha === t.id)} todosClipes={clipes} duracao={duracao} snap={snap} qps={qps} selecionar={selecionar} selecionado={selecionado} ocupado={ocupado} edicaoBloqueada={somenteLeitura} mover={(id, delta) => void operar('mover', { clipes: [id], delta })} aparar={(id, side, frame) => void operar('aparar', { clipe: id, lado: side, quadro: frame })} alterarTrilha={(valor) => void operar('trilha', { acao: 'trancada', trilha: t.id, valor })} />)}
        </div>}

        {clip && <section className="morph-timeline__inspetor" aria-label="Propriedades do clipe selecionado">
          <div className="morph-timeline__inspetor-titulo"><div><p>Clipe selecionado</p><h2>{clip.nome || clip.id}</h2><small>{clip.id} · {trilhaSelecionada?.nome ?? clip.trilha}</small></div><div className="morph-timeline__movimento"><button type="button" disabled={!podeEditar} onClick={() => void mover(clip, -1)}>Mover −</button><button type="button" disabled={!podeEditar} onClick={() => void mover(clip, 1)}>Mover +</button></div></div>
          <div className="morph-timeline__campos">
            <label>Nome<input value={valorRascunho('nome', clip.nome ?? '')} disabled={!podeEditar} onChange={e => mudarRascunho('nome', e.target.value)} onBlur={e => { const value = e.currentTarget.value; if (value !== (clip.nome ?? '')) void editar({ nome: value }); }} /></label>
            <label>Duração (quadros)<input type="number" min={1} value={valorRascunho('dur', clip.dur)} disabled={!podeEditar} onChange={e => mudarRascunho('dur', e.target.value)} onBlur={e => { const value = Number(e.currentTarget.value); if (Number.isSafeInteger(value) && value >= 1 && value !== clip.dur) void operar('aparar', { clipe: clip.id, lado: 'dir', quadro: clip.inicio + value }); }} /></label>
            <label>Volume<input type="number" min={0} max={4} step={0.1} value={valorRascunho('volume', clip.volume ?? 1)} disabled={!podeEditar} onChange={e => mudarRascunho('volume', e.target.value)} onBlur={e => { const value = Number(e.currentTarget.value); if (value !== (clip.volume ?? 1)) void editar({ volume: value }); }} /></label>
            <label>Velocidade<input type="number" min={0.25} max={4} step={0.05} value={valorRascunho('velocidade', clip.velocidade ?? 1)} disabled={!podeEditar} onChange={e => mudarRascunho('velocidade', e.target.value)} onBlur={e => { const value = Number(e.currentTarget.value); if (value !== (clip.velocidade ?? 1)) void editar({ velocidade: value }); }} /></label>
            <label>Fade de entrada (quadros)<input type="number" min={0} max={clip.dur} value={valorRascunho('fade_in', clip.fade_in ?? 0)} disabled={!podeEditar} onChange={e => mudarRascunho('fade_in', e.target.value)} onBlur={e => { const value = Number(e.currentTarget.value); if (value >= 0 && value !== (clip.fade_in ?? 0)) void editar({ fade_in: value }); }} /></label>
            <label>Fade de saída (quadros)<input type="number" min={0} max={clip.dur} value={valorRascunho('fade_out', clip.fade_out ?? 0)} disabled={!podeEditar} onChange={e => mudarRascunho('fade_out', e.target.value)} onBlur={e => { const value = Number(e.currentTarget.value); if (value >= 0 && value !== (clip.fade_out ?? 0)) void editar({ fade_out: value }); }} /></label>
            <label>Mídia<select value={clip.midia ?? ''} disabled={!podeEditar} onChange={e => void editar({ midia: e.target.value })}><option value="">Sem mídia</option>{Object.entries(ativos).filter(([, m]) => m.tipo === clip.tipo || (clip.tipo === 'som' && m.tipo === 'audio')).map(([id, m]) => <option value={id} key={id}>{id}{m.caminho ? ` · ${m.caminho}` : ''}</option>)}</select></label>
            <label>Cena / bloco<input value={`${cenaDe(clip) === null ? '—' : cenaDe(clip)! + 1} / ${blocoDe(clip) ?? '—'}`} readOnly /></label>
          </div>
          <div className="morph-timeline__inspetor-acoes"><label>Cortar no quadro<input aria-label="Cortar no quadro" type="number" min={clip.inicio + 1} max={clip.inicio + clip.dur - 1} value={quadroCorte ?? clip.inicio + Math.max(1, Math.floor(clip.dur / 2))} disabled={!podeEditar || clip.dur < 2} onChange={e => setQuadroCorte(Number(e.target.value))} /></label>
            <button type="button" disabled={!podeEditar || clip.dur < 2} onClick={() => void dividir(clip, quadroCorte ?? clip.inicio + Math.max(1, Math.floor(clip.dur / 2)))}>Cortar clipe</button>
          </div>
          <div className="morph-timeline__contexto-tars">
            <label>Pedir mudança contextual ao TARS<textarea value={pedidoTars} maxLength={1000} disabled={!estado.itemTars || ocupado} onChange={e => setPedidoTars(e.target.value)} placeholder="Descreva a mudança para este clipe, cena ou bloco" /></label>
            <button type="button" disabled={!estado.itemTars || !pedidoTars.trim() || ocupado} onClick={() => void pedirContextoTars()}>Enviar ao TARS</button>
            {!estado.itemTars && <small>Inicie uma etapa de produção para vincular este vídeo a um Item do TARS.</small>}
          </div>
        </section>}
        <footer className="morph-timeline__rodape"><span>Documento v{estado.documento.versao} · {clipes.length} clipe(s) · {segundos(duracao, qps)}</span><span>{somenteLeitura ? 'Somente leitura' : 'Editável'}</span></footer>
      </>}
    </section>
  );
}

function Track({ trilha, clipes, todosClipes, duracao, snap, selecionar, selecionado, qps, ocupado, edicaoBloqueada, mover, aparar, alterarTrilha }: { trilha: Trilha; clipes: Clipe[]; todosClipes: Clipe[]; duracao: number; snap: boolean; selecionar: (id: string) => void; selecionado: string; qps: number; ocupado: boolean; edicaoBloqueada: boolean; mover: (id: string, delta: number) => void; aparar: (id: string, side: 'esq' | 'dir', frame: number) => void; alterarTrilha: (valor: boolean) => void }) {
  const gesture = useRef<{ clip: Clipe; startX: number; side: 'mover' | 'esq' | 'dir'; changed: boolean; delta?: number; frame?: number } | null>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const down = (event: React.PointerEvent<HTMLButtonElement>, clip: Clipe) => {
    if (ocupado || edicaoBloqueada || trilha.trancada || event.button !== 0) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); selecionar(clip.id);
    const rect = event.currentTarget.getBoundingClientRect(), edge = Math.min(8, rect.width / 5);
    gesture.current = { clip, startX: event.clientX, side: event.clientX - rect.left < edge ? 'esq' : rect.right - event.clientX < edge ? 'dir' : 'mover', changed: false };
  };
  const move = (event: React.PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current, line = lineRef.current;
    if (!g || !line) return;
    const frameDelta = Math.round((event.clientX - g.startX) * duracao / line.clientWidth);
    const snapFrames = snap ? qps : 1;
    let delta = Math.round(frameDelta / snapFrames) * snapFrames;
    if (delta === 0) return;
    if (g.side === 'mover') {
      const targets = todosClipes.filter(other => other.id !== g.clip.id).flatMap(other => [{ quadro: other.inicio, tipo: 'borda' }, { quadro: other.inicio + other.dur, tipo: 'borda' }]);
      const start = imantarQuadro(g.clip.inicio + delta, targets, snap, null, Math.max(1, Math.ceil(9 * duracao / line.clientWidth)));
      delta = deslocamentoSemColisao([g.clip], start.quadro - g.clip.inicio, todosClipes.filter(other => other.id !== g.clip.id)) ?? 0;
      if (delta) { g.changed = true; g.delta = delta; }
    } else {
      const end = g.side === 'esq' ? g.clip.inicio + delta : g.clip.inicio + g.clip.dur + delta;
      const trimmed = apararQuadros(g.clip, g.side, end, todosClipes.filter(other => other.trilha === g.clip.trilha && other.id !== g.clip.id));
      g.changed = trimmed.inicio !== g.clip.inicio || trimmed.dur !== g.clip.dur;
      g.frame = g.side === 'esq' ? trimmed.inicio : trimmed.inicio + trimmed.dur;
    }
  };
  const up = () => {
    const g = gesture.current; gesture.current = null;
    if (!g?.changed) return;
    if (g.side === 'mover' && g.delta) mover(g.clip.id, g.delta);
    else if (g.side !== 'mover' && g.frame !== undefined) aparar(g.clip.id, g.side, g.frame);
  };
  return <section className="morph-timeline__trilha"><header><div><strong>{trilha.nome}</strong><small>{trilha.tipo} · {clipes.length} clipe(s)</small></div><button type="button" aria-pressed={Boolean(trilha.trancada)} disabled={ocupado || edicaoBloqueada} onClick={() => alterarTrilha(!trilha.trancada)}>{trilha.trancada ? 'Destrancar trilha' : 'Trancar trilha'}</button></header>
    <div className="morph-timeline__linha" ref={lineRef} style={{ minWidth: `${Math.max(100, duracao / qps * 28)}%` }}>{clipes.map(c => <button type="button" key={c.id} className={`morph-timeline__clip${c.id === selecionado ? ' is-selected' : ''}`} style={{ left: `${c.inicio / Math.max(1, duracao) * 100}%`, width: `${Math.max(1.6, c.dur / Math.max(1, duracao) * 100)}%`, cursor: trilha.trancada ? 'not-allowed' : 'grab', touchAction: 'none' }} onPointerDown={event => down(event, c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => selecionar(c.id)} title={`${c.nome || c.id}: ${segundos(c.inicio, qps)} · ${segundos(c.dur, qps)} (drag para mover; bordas para aparar)`}><strong>{c.nome || c.tipo}</strong><small>{segundos(c.dur, qps)}</small></button>)}</div>
  </section>;
}

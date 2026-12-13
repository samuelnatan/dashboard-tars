import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowUpRight, Film, Image as ImageIcon, LoaderCircle } from 'lucide-react';
import { AvisoRevisaoSubstituida } from '../componentes/AvisoRevisaoSubstituida';
import { FeedbackRevisao } from '../componentes/FeedbackRevisao';
import type { ArtefatoRevisao, ContextoEpisodioRevisao, RevisaoVideo } from '../dados/contrato';
import { rotaFilaMorph, rotaRevisao, rotaVideo } from '../lib/rota';
import { FilaEsteiraResumo } from './ReviewEsteira';
import '../estilos/revisao.css';
import '../estilos/leitor.css';

const LeitorMarkdown = lazy(async () => ({ default: (await import('../componentes/LeitorMarkdown')).LeitorMarkdown }));

const nomes: Record<ArtefatoRevisao['papel'], string> = {
  roteiro: 'Roteiro', locucao: 'Locução', storyboard: 'Storyboard', contact_sheet: 'Folha de contato',
  cover_candidate: 'Capa candidata', preview: 'Preview', master: 'Master', youtube: 'YouTube', qa: 'QA',
};
const estados: Record<RevisaoVideo['estado'], string> = {
  aguardando_revisao: 'Aguardando revisão', substituida: 'Substituída', aprovada: 'Aprovada', reprovada: 'Reprovada',
};
const tiposStudio: Record<string, string> = {
  roteiro: 'Roteiro', fontes: 'Fontes', analise: 'Análise', revisao_editorial: 'Revisão editorial', titulos: 'Títulos',
  estrutura_narrativa: 'Estrutura narrativa', roteiro_visual: 'Roteiro visual', briefing: 'Briefing',
  qa_editorial: 'Auditoria editorial', relatorio_tecnico: 'Relatório técnico',
};
const nomeCanal = (id: string) => id === 'jardim-vertical-em-casa' ? 'Jardim Vertical em Casa' : id.replaceAll('-', ' ');
const nomeLinha = (id?: string) => id === 'historica' ? 'Histórico · congelado' : id?.startsWith('reboot') ? id.toUpperCase() : 'Principal';
const estadosEtapa: Record<string, string> = {
  pendente: 'Pendente', aguardando_samuel: 'Aguardando você', aprovado: 'Aprovado', reprovado: 'Reprovado',
  nao_iniciada: 'Não executada', em_producao: 'Em produção', aguardando_revisao: 'Aguardando revisão',
  aprovada: 'Aprovada', reprovada: 'Reprovada', bloqueada: 'Bloqueada', arquivada: 'Arquivada',
  nao_registrado: 'Sem registro',
};
const etapasProducao = [
  ['Briefing e títulos', 'editorial', 'G01'], ['Roteiro', 'editorial', 'G02'], ['Locução', 'voz'],
  ['Direção audiovisual', 'direcao_visual'], ['Assets', 'assets'], ['Montagem estática', 'estatico'],
  ['Animações e templates', 'previa'], ['Prévia 480p', 'previa'], ['Sound design', 'sound_design'],
  ['Master', 'master'], ['Auditoria HAL', 'qa'], ['Entrega e publicação', 'publicacao'],
] as const;
const endpoint = (url: string) => fetch(url).then(async response => {
  if (!response.ok) throw new Error(response.status === 404 ? 'Revisão indisponível.' : 'Não foi possível carregar as revisões.');
  return response.json();
});

function useDados<T>(url: string): { dados: T | null; erro: string | null } {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    const carregar = () => void endpoint(url).then(value => { if (ativo) { setDados(value as T); setErro(null); } })
      .catch(error => { if (ativo) setErro(error instanceof Error ? error.message : 'Falha ao carregar.'); });
    carregar();
    const stream = typeof EventSource === 'undefined' ? null : new EventSource('/api/eventos');
    stream?.addEventListener('revisao.mudou', carregar);
    const reconciliation = window.setInterval(carregar, 30_000);
    return () => { ativo = false; stream?.close(); window.clearInterval(reconciliation); };
  }, [url]);
  return { dados, erro };
}

function EstadoChip({ revisao }: { revisao: RevisaoVideo }) {
  return <span className="review-chip" data-state={revisao.estado}>
    {revisao.estado === 'aguardando_revisao' && revisao.vigente && revisao.decisao_humana ? 'Aguardando você' : estados[revisao.estado]}
  </span>;
}

function EstadosIndependentes({ revisao }: { revisao: RevisaoVideo }) {
  const temRelatorio = revisao.artefatos.some(a => a.papel === 'qa' && a.estado === 'disponivel');
  return <section className="review-section review-independent"><h2>Estados independentes da revisão</h2>
    <dl><div><dt>Direitos</dt><dd>{revisao.direitos_status ?? 'Não declarado no manifesto do episódio'}</dd></div>
      <div><dt>QA</dt><dd>{revisao.qa_status ?? (temRelatorio ? 'Relatório anexado; decisão não inferida' : 'Não registrado')}</dd></div>
      <div><dt>Publicação</dt><dd>{revisao.publicacao_status ?? 'Não registrada'}</dd></div></dl>
    <p>Aguardar revisão visual não altera direitos, QA nem publicação.</p>
  </section>;
}

function CartaoRevisao({ revisao }: { revisao: RevisaoVideo }) {
  return <article className="review-card">
    <div className="review-card-top"><span>{revisao.etapa}</span><EstadoChip revisao={revisao} /></div>
    <h2><a href={rotaRevisao(revisao.id)}>{revisao.titulo}</a></h2>
    <p>{nomeCanal(revisao.canal_id)} · {nomeLinha(revisao.linha)} · {revisao.versao} · {new Date(revisao.criada_em).toLocaleString('pt-BR')}</p>
    <div className="review-card-bottom"><span>{revisao.artefatos.filter(a => a.estado === 'disponivel').length} entregáveis</span>
      <a href={rotaRevisao(revisao.id)}>Abrir versão <ArrowUpRight size={15} aria-hidden /></a></div>
  </article>;
}

function GradeRevisoes({ revisoes, vazia }: { revisoes: RevisaoVideo[]; vazia: string }) {
  return revisoes.length ? <div className="review-grid">{revisoes.map(review => <CartaoRevisao key={review.id} revisao={review} />)}</div>
    : <p className="review-empty">{vazia}</p>;
}

export function ReviewCenter() {
  const { dados, erro } = useDados<RevisaoVideo[]>('/api/revisoes');
  const revisoes = dados ?? [];
  const canais = new Map<string, Map<string, RevisaoVideo>>();
  for (const revisao of revisoes) {
    const videos = canais.get(revisao.canal_id) ?? new Map<string, RevisaoVideo>();
    if (!videos.has(revisao.video_id)) videos.set(revisao.video_id, revisao);
    canais.set(revisao.canal_id, videos);
  }
  return <section className="review-page">
    <header className="review-heading"><div><p className="review-kicker">ENTREGÁVEIS AUDIOVISUAIS</p><h1>Review Center</h1>
      <p>Roteiros e entregáveis agrupados por canal e episódio.</p></div>
      <a className="review-secondary" href="#/recentes">Ver Recentes</a></header>
    {erro && <p role="alert" className="review-notice">{erro}</p>}
    {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Sincronizando manifestos…</p>}
    {dados && !canais.size && <p className="review-empty">Nenhuma revisão indexada.</p>}
    {[...canais].map(([canal, videos]) => <section className="review-section" key={canal}>
      <h2>{nomeCanal(canal)}</h2>
      <div className="review-grid">{[...videos.values()].map(revisao => <article className="review-card" key={revisao.video_id}>
        <div className="review-card-top"><span>{revisao.video_id} · {nomeLinha(revisao.linha)}</span><EstadoChip revisao={revisao} /></div>
        <h3><a href={rotaVideo(canal, revisao.video_id)}>{revisao.titulo}</a></h3>
        <div className="review-card-bottom"><span>{revisao.versao}</span>
          <a href={rotaVideo(canal, revisao.video_id)}>Abrir episódio <ArrowUpRight size={15} aria-hidden /></a></div>
      </article>)}</div>
    </section>)}
    <FilaEsteiraResumo />
  </section>;
}

export function RecentesRevisao() {
  const { dados, erro } = useDados<RevisaoVideo[]>('/api/revisoes-recentes');
  return <section className="review-page"><header className="review-heading"><div><p className="review-kicker">HISTÓRICO NAVEGÁVEL</p><h1>Recentes</h1><p>Entregas indexadas por versão, sem alertas ou notificações próprias.</p></div></header>
    {erro && <p role="alert" className="review-notice">{erro}</p>}
    {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Sincronizando manifestos…</p>}
    <GradeRevisoes revisoes={dados ?? []} vazia="Nenhuma entrega foi registrada ainda." />
  </section>;
}

function Artifact({ review, artifact, zoom, onZoom, abrir = false }: {
  review: RevisaoVideo; artifact: ArtefatoRevisao; zoom: number; onZoom: (n: number) => void; abrir?: boolean;
}) {
  const src = `/api/revisoes/${encodeURIComponent(review.id)}/artefatos/${encodeURIComponent(artifact.id)}`;
  const [lendo, setLendo] = useState(abrir);
  const principal = artifact.id === review.artefato_principal;
  const nomeArquivo = artifact.caminho.split(/[\\/]/).at(-1);
  const nome = tiposStudio[artifact.tipo_studio ?? ''] ??
    (artifact.mime.startsWith('text/markdown') && !principal
      ? nomeArquivo?.replace(/\.md$/i, '').replaceAll('-', ' ')
      : undefined) ?? nomes[artifact.papel];
  const narrado = nomeArquivo?.toUpperCase() === 'ROTEIRO-NARRADO.MD';
  if (artifact.estado === 'ausente') return <div className="review-artifact review-missing"><h3>{nomes[artifact.papel]}</h3><p>{artifact.diagnostico ?? 'Arquivo indisponível nesta versão.'}</p></div>;
  if (artifact.mime.startsWith('text/markdown')) return <>
    <button type="button" className={principal ? 'review-primary' : 'review-file'} onClick={() => setLendo(true)}>
      {principal ? `Ler ${narrado ? 'roteiro narrado' : nome.toLowerCase()}` : `Abrir ${nome.toLowerCase()}`} · {artifact.versao}
    </button>
    {lendo && <Suspense fallback={<p role="status">Abrindo leitor…</p>}>
      <LeitorMarkdown key={`${review.manifesto_sha256}:${artifact.sha256}`} revisao={review} artefato={artifact} fechar={() => setLendo(false)}
        feedback={ancora => <FeedbackRevisao revisao={review} artefato={artifact} ancora={ancora} />} />
    </Suspense>}
  </>;
  if (artifact.papel === 'youtube' && artifact.url) return <section className="review-artifact"><h3>Vídeo publicado</h3><a href={artifact.url} target="_blank" rel="noreferrer">Abrir no YouTube <ArrowUpRight size={15} aria-hidden /></a></section>;
  if (artifact.papel === 'preview') return <section className="review-artifact review-preview"><div className="review-artifact-title"><div><p className="review-kicker">{artifact.versao}</p><h3>Preview da versão exata</h3></div><Film size={19} aria-hidden /></div>
    <video controls preload="metadata" playsInline src={src} aria-label={`Preview ${review.versao}`} />
    <p>MP4 · {Math.round(artifact.tamanho / 1_000_000)} MB · {artifact.sha256.slice(0, 12)}…</p></section>;
  if (artifact.papel === 'locucao') return <section className="review-artifact"><h3>Locução · {artifact.versao}</h3><audio controls preload="none" src={src} /></section>;
  if (artifact.papel === 'contact_sheet') return <section className="review-artifact"><div className="review-artifact-title"><h3>Folha de contato · {artifact.versao}</h3><ImageIcon size={19} aria-hidden /></div>
    {artifact.mime.startsWith('image/') ? <><label className="review-zoom">Zoom <input aria-label="Zoom da folha de contato" type="range" min="1" max="3" step="0.1" value={zoom} onChange={e => onZoom(Number(e.target.value))} /></label>
      <div className="review-sheet-viewport"><img src={src} alt={`Folha de contato ${artifact.versao}`} style={{ transform: `scale(${zoom})` }} /></div></>
      : <object className="review-pdf" data={src} type={artifact.mime}><a href={src}>Abrir folha de contato</a></object>}</section>;
  if (artifact.papel === 'cover_candidate') return <figure className="review-cover"><img loading="lazy" src={src} alt={`Capa candidata ${artifact.versao}`} /><figcaption>{nomes[artifact.papel]} · {artifact.versao}</figcaption></figure>;
  if (artifact.papel === 'qa') return <figure className="review-qa"><img loading="lazy" src={src} alt={`Evidência de QA ${artifact.versao}`} /><figcaption>QA · {artifact.versao}</figcaption></figure>;
  return <a className="review-file" href={src} target="_blank" rel="noreferrer">{nomes[artifact.papel]} · {artifact.versao}</a>;
}

function previewsDoEpisodio(revisao: RevisaoVideo) {
  if (revisao.video_id !== 'jvc-ep004') return [];
  return revisao.artefatos.filter(artefato => artefato.papel === 'preview' && artefato.estado === 'disponivel');
}

function previewPrincipalEp04(revisao: RevisaoVideo) {
  const previews = previewsDoEpisodio(revisao);
  return previews.find(artefato => /som|sound/i.test(`${artefato.id} ${artefato.versao} ${artefato.caminho}`)) ?? previews[0];
}

export function PaginaRevisao({ id, artefato }: { id: string; artefato?: string }) {
  const { dados, erro } = useDados<RevisaoVideo>(`/api/revisoes/${encodeURIComponent(id)}`);
  if (dados?.id !== id) return <section className="review-page"><p role={erro ? 'alert' : 'status'} className="review-loading">{erro ?? 'Carregando versão…'}</p></section>;
  return <section className="review-page"><a className="review-back" href="#/revisao">← Review Center</a>
    <header className="review-heading"><div><p className="review-kicker">{dados.etapa} · {dados.versao}</p><h1>{dados.titulo}</h1>
      <p>{nomeCanal(dados.canal_id)} · {dados.video_id} · {nomeLinha(dados.linha)}</p></div><EstadoChip revisao={dados} /></header>
    <a className="review-secondary" href={rotaVideo(dados.canal_id, dados.video_id)}>Todas as revisões do episódio</a>
    <ConteudoRevisao key={`${dados.id}:${artefato ?? ''}`} revisao={dados} abrir={artefato} />
    <EstadosIndependentes revisao={dados} />
  </section>;
}

function ConteudoRevisao({ revisao, abrir }: { revisao: RevisaoVideo; abrir?: string }) {
  const [zoom, setZoom] = useState(1);
  const principal = revisao.artefatos.find(a => a.id === revisao.artefato_principal);
  const documentoPrincipal = principal?.mime.startsWith('text/markdown') ? principal : undefined;
  const previewEp04 = previewPrincipalEp04(revisao);
  const previewEp04Alternativos = previewsDoEpisodio(revisao).filter(artefato => artefato.id !== previewEp04?.id);
  const complementares = (documentoPrincipal ? revisao.artefatos.filter(artefato => artefato !== principal) : revisao.artefatos)
    .filter(artefato => !previewEp04 || artefato.papel !== 'preview');
  return <div className="review-revision-content">
    <AvisoRevisaoSubstituida revisao={revisao} />
    {revisao.diagnostico && <p className="review-notice" role="alert">As cópias do manifesto divergem. Decisão indisponível.</p>}
    {revisao.substitui && <p>Substitui <a href={rotaRevisao(revisao.substitui)}>{revisao.substitui}</a></p>}
    {revisao.roteamento && <p>{revisao.gate ? `${revisao.gate} · ` : ''}{revisao.roteamento.responsible_bot} · {revisao.roteamento.linear_issue}
      {' · Próxima etapa: '}{revisao.roteamento.next_stage === 'locucao' ? 'Locução' : revisao.roteamento.next_stage.replaceAll('_', ' ')}</p>}
    {previewEp04 && <section className="review-section"><h2>Prévia principal · 480p</h2>
      <Artifact review={revisao} artifact={previewEp04} zoom={zoom} onZoom={setZoom} abrir={previewEp04.id === abrir} />
      {previewEp04Alternativos.length > 0 && <details className="review-technical"><summary>Variações técnicas e arquivos auxiliares · {previewEp04Alternativos.length}</summary><ul>
        {previewEp04Alternativos.map(artefato => <li key={artefato.id}><a href={`/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(artefato.id)}`} target="_blank" rel="noreferrer">{artefato.versao} · arquivo preservado</a></li>)}
      </ul></details>}
    </section>}
    {documentoPrincipal && <section className="review-principal"><h3>Documento principal</h3>
      <Artifact review={revisao} artifact={documentoPrincipal} zoom={zoom} onZoom={setZoom} abrir={documentoPrincipal.id === abrir} />
    </section>}
    {documentoPrincipal && !!complementares.length && <h3>Materiais complementares</h3>}
    <div className="review-artifacts">{complementares.map(artifact =>
      <Artifact key={artifact.id} review={revisao} artifact={artifact} zoom={zoom} onZoom={setZoom} abrir={artifact.id === abrir} />)}
    </div>
    {principal?.estado === 'disponivel' && !documentoPrincipal && <FeedbackRevisao
      key={`${revisao.manifesto_sha256}:${principal.sha256}`} revisao={revisao} artefato={principal} ancora={null} />}
  </div>;
}

function RevisaoExpandivel({ revisao, inicial }: { revisao: RevisaoVideo; inicial: boolean }) {
  const [aberta, setAberta] = useState(inicial);
  return <details className="review-revision" open={aberta} onToggle={event => setAberta(event.currentTarget.open)}>
    <summary><span><strong>{revisao.etapa} · {revisao.versao}</strong>
      <small>{new Date(revisao.criada_em).toLocaleDateString('pt-BR')}</small></span>
      <EstadoChip revisao={revisao} /></summary>
    {aberta && <><ConteudoRevisao revisao={revisao} />
      <a className="review-exact-link" href={rotaRevisao(revisao.id, revisao.artefato_principal)}>Link desta revisão <ArrowUpRight size={14} /></a></>}
  </details>;
}

export function PaginaVideo({ canalId, videoId }: { canalId: string; videoId: string }) {
  const base = `/api/canais/${encodeURIComponent(canalId)}/videos/${encodeURIComponent(videoId)}`;
  const { dados, erro } = useDados<RevisaoVideo[]>(`${base}/revisoes`);
  const { dados: contexto } = useDados<ContextoEpisodioRevisao>(`${base}/contexto-revisao`);
  const [filtro, setFiltro] = useState('');
  const linhas = new Map<string, RevisaoVideo[]>();
  for (const revisao of dados ?? []) {
    const linha = revisao.linha ?? 'principal';
    linhas.set(linha, [...(linhas.get(linha) ?? []), revisao]);
  }
  for (const linha of contexto?.linhas ?? []) if (!linhas.has(linha.id)) linhas.set(linha.id, []);
  const semCanal = dados?.[0]?.sem_canal;
  return <section className="review-page"><a className="review-back" href={semCanal ? '#/revisao' : '#/canais'}>
    {semCanal ? '← Review Center' : '← Biblioteca de Canais'}</a>
    <header className="review-heading"><div><p className="review-kicker">{nomeCanal(canalId)} · {videoId}</p><h1>{dados?.[0]?.titulo ?? videoId}</h1></div>
      <a className="review-secondary" href={rotaFilaMorph(canalId, videoId)}>Fila da esteira MORPH</a></header>
    {erro && <p role="alert" className="review-notice">{erro}</p>}
    {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Carregando biblioteca…</p>}
    {linhas.size > 1 && <label className="review-filter">Linha de produção <select value={filtro} onChange={event => setFiltro(event.target.value)}>
      <option value="">Todas</option>{[...linhas.keys()].map(linha => <option value={linha} key={linha}>{nomeLinha(linha)}</option>)}
    </select></label>}
    {[...linhas].filter(([linha]) => !filtro || filtro === linha).map(([linha, revisoes]) => <section className="review-section" key={linha}>
      <h2>{nomeLinha(linha)}</h2>
      {revisoes.map((revisao, index) => <RevisaoExpandivel key={`${revisao.id}:${index === 0}`} revisao={revisao} inicial={index === 0} />)}
      {contexto?.linhas.filter(item => item.id === linha && item.status === 'ativa' && item.etapas?.length).map(item =>
        <details className="review-revision" key={item.id}>
          <summary>Etapas da produção</summary>
          <ol className="review-revision-content">{etapasProducao.map(([nome, etapa, gate]) => {
            const status = (gate && item.gates.find(item => item.id === gate)?.status) ||
              item.etapas.find(item => item.id === etapa)?.status || 'nao_registrado';
            return <li key={nome}>{nome} · {estadosEtapa[status] ?? status.replaceAll('_', ' ')}</li>;
          })}</ol>
        </details>)}
      {linha === 'historica' && !!contexto?.historico.length && <>
        <p>Aprovação não registrada</p>
        {contexto.historico.map(versao => <details className="review-revision" key={versao.versao}>
          <summary>{versao.versao} · {versao.arquivos ? `${versao.arquivos} arquivos preservados` : 'Sem artefatos'}</summary>
          {versao.direitos && <p className="review-revision-content">{versao.direitos}</p>}
        </details>)}
      </>}
    </section>)}
    {dados?.[0] && <EstadosIndependentes revisao={dados[0]} />}
    {dados && !dados.length && <p className="review-empty">Nenhuma etapa foi indexada para este vídeo.</p>}
  </section>;
}

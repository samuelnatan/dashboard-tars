import { useEffect, useState } from 'react';
import { ArrowUpRight, Film, Image as ImageIcon, LoaderCircle } from 'lucide-react';
import type { ArtefatoRevisao, RevisaoVideo } from '../dados/contrato';
import { rotaRevisao, rotaVideo } from '../lib/rota';
import '../estilos/revisao.css';

const nomes: Record<ArtefatoRevisao['papel'], string> = {
  roteiro: 'Roteiro', locucao: 'Locução', storyboard: 'Storyboard', contact_sheet: 'Folha de contato',
  cover_candidate: 'Capa candidata', preview: 'Preview', master: 'Master', youtube: 'YouTube', qa: 'QA',
};
const estados: Record<RevisaoVideo['estado'], string> = {
  aguardando_revisao: 'Aguardando revisão', substituida: 'Substituída', aprovada: 'Aprovada', reprovada: 'Reprovada',
};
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
  return <span className="review-chip" data-state={revisao.estado}>{estados[revisao.estado]}</span>;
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
    <p>Jardim Vertical · {revisao.versao} · {new Date(revisao.criada_em).toLocaleString('pt-BR')}</p>
    <div className="review-card-bottom"><span>{revisao.artefatos.filter(a => a.estado === 'disponivel').length} entregáveis</span>
      <a href={rotaRevisao(revisao.id)}>Abrir versão <ArrowUpRight size={15} aria-hidden /></a></div>
  </article>;
}

function GradeRevisoes({ revisoes, vazia }: { revisoes: RevisaoVideo[]; vazia: string }) {
  return revisoes.length ? <div className="review-grid">{revisoes.map(review => <CartaoRevisao key={review.id} revisao={review} />)}</div>
    : <p className="review-empty">{vazia}</p>;
}

function EpisodiosRevisao({ revisoes, vazia }: { revisoes: RevisaoVideo[]; vazia: string }) {
  const grupos = new Map<string, RevisaoVideo[]>();
  for (const revisao of revisoes) {
    const chave = `${revisao.canal_id}:${revisao.video_id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), revisao]);
  }
  return grupos.size ? <div className="review-episodes">{[...grupos.values()].map(versoes => {
    const atual = versoes[0]!;
    const rotulo = atual.video_id === 'jvc-ep004' ? 'EP04 — Quanto custa começar' : atual.titulo;
    return <section className="review-episode" key={`${atual.canal_id}:${atual.video_id}`}>
      <header><div><p className="review-kicker">{atual.canal_id}</p><h2><a href={rotaVideo(atual.canal_id, atual.video_id)}>{rotulo}</a></h2></div><span>{versoes.length} {versoes.length === 1 ? 'etapa' : 'etapas'}</span></header>
      <div className="review-stage-list">{versoes.map(r => <a className="review-stage" key={r.id} href={rotaRevisao(r.id)}><span className="review-stage-dot" aria-hidden/><span><strong>{r.etapa}</strong><small>{r.versao} · {new Date(r.criada_em).toLocaleDateString('pt-BR')}</small></span><EstadoChip revisao={r}/><ArrowUpRight size={14}/></a>)}</div>
    </section>;
  })}</div> : <p className="review-empty">{vazia}</p>;
}

export function ReviewCenter() {
  const { dados, erro } = useDados<RevisaoVideo[]>('/api/revisoes');
  const revisoes = dados ?? [];
  return <section className="review-page">
    <header className="review-heading"><div><p className="review-kicker">ENTREGÁVEIS AUDIOVISUAIS</p><h1>Review Center</h1>
      <p>Versões identificadas por manifesto. A decisão continua no Orca.</p></div>
      <a className="review-secondary" href="#/recentes">Ver Recentes</a></header>
    {erro && <p role="alert" className="review-notice">{erro}</p>}
    {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Sincronizando manifestos…</p>}
    <section className="review-section"><div className="review-section-title"><h2>Aguardando sua revisão</h2><span>{revisoes.filter(r => r.estado === 'aguardando_revisao' && r.decisao_humana).length}</span></div>
      <EpisodiosRevisao revisoes={revisoes.filter(r => r.estado === 'aguardando_revisao' && r.decisao_humana)} vazia="Nenhuma revisão pendente no momento." />
    </section>
    <section className="review-section"><div className="review-section-title"><h2>Versões anteriores</h2></div>
      <EpisodiosRevisao revisoes={revisoes.filter(r => r.estado !== 'aguardando_revisao')} vazia="Nenhuma versão anterior indexada." />
    </section>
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

function Artifact({ review, artifact, zoom, onZoom }: { review: RevisaoVideo; artifact: ArtefatoRevisao; zoom: number; onZoom: (n: number) => void }) {
  const src = `/api/revisoes/${encodeURIComponent(review.id)}/artefatos/${encodeURIComponent(artifact.id)}`;
  if (artifact.estado === 'ausente') return <div className="review-artifact review-missing"><h3>{nomes[artifact.papel]}</h3><p>Arquivo indisponível nesta versão.</p></div>;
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

export function PaginaRevisao({ id }: { id: string }) {
  const { dados, erro } = useDados<RevisaoVideo>(`/api/revisoes/${encodeURIComponent(id)}`);
  const [zoom, setZoom] = useState(1);
  if (!dados) return <section className="review-page"><p role={erro ? 'alert' : 'status'} className="review-loading">{erro ?? 'Carregando versão…'}</p></section>;
  const artifacts = dados.artefatos;
  const previews = artifacts.filter(a => a.papel === 'preview' && a.estado === 'disponivel');
  const previewPrincipal = previews.find(a => /som|sound/i.test(`${a.id} ${a.versao} ${a.caminho}`)) ?? previews[0];
  const previewsAlternativos = previews.filter(a => a.id !== previewPrincipal?.id);
  const identidade = dados.video_id === 'jvc-ep004' ? 'EP04 — Quanto custa começar' : dados.titulo;
  return <section className="review-page"><a className="review-back" href="#/revisao">← Review Center</a>
    <header className="review-heading"><div><p className="review-kicker">{dados.etapa} · {dados.versao}</p><h1>{identidade}</h1>
      <p>Jardim Vertical · Longform · MORPH · título comercial em documentação editorial</p><small>{dados.titulo} · revisão {dados.id}</small></div><EstadoChip revisao={dados} /></header>
    <div className="review-exact"><strong>Versão exata</strong><span>Este link abre os arquivos desta revisão. Versões futuras permanecem em histórico separado.</span></div>
    <EstadosIndependentes revisao={dados} />
    <section className="review-section"><h2>Etapa · {dados.etapa}</h2>
      <div className="review-artifacts">{[previewPrincipal, ...artifacts.filter(a => a.papel === 'contact_sheet' || a.papel === 'locucao')].filter((a): a is ArtefatoRevisao => Boolean(a)).map(a => <Artifact key={a.id} review={dados} artifact={a} zoom={zoom} onZoom={setZoom} />)}</div>
      {previewsAlternativos.length > 0 && <details className="review-technical"><summary>Variações técnicas e arquivos auxiliares · {previewsAlternativos.length}</summary><ul>{previewsAlternativos.map(a => <li key={a.id}><a href={`/api/revisoes/${encodeURIComponent(dados.id)}/artefatos/${encodeURIComponent(a.id)}`} target="_blank" rel="noreferrer">{a.versao} · arquivo preservado</a></li>)}</ul></details>}
    </section>
    {!!artifacts.filter(a => a.papel === 'cover_candidate').length && <section className="review-section"><h2>Capas candidatas</h2>
      <div className="review-covers">{artifacts.filter(a => a.papel === 'cover_candidate').map(a => <Artifact key={a.id} review={dados} artifact={a} zoom={zoom} onZoom={setZoom} />)}</div></section>}
    <details className="review-technical"><summary>Auditoria e arquivos técnicos · {artifacts.filter(a => ['qa', 'master', 'roteiro', 'storyboard'].includes(a.papel)).length}</summary><div className="review-files">{artifacts.filter(a => ['qa', 'master', 'roteiro', 'storyboard'].includes(a.papel)).map(a => <Artifact key={a.id} review={dados} artifact={a} zoom={zoom} onZoom={setZoom} />)}</div></details>
    <section className="review-orca"><h2>Feedback no Orca</h2><p>Envie seus comentários ao worker pelo Orca com a referência <code>{dados.id} · {dados.versao}</code>. Nenhuma decisão é registrada aqui.</p>
      <a href={rotaVideo(dados.canal_id, dados.video_id)}>Abrir página do vídeo</a></section>
  </section>;
}

export function PaginaVideo({ canalId, videoId }: { canalId: string; videoId: string }) {
  const { dados, erro } = useDados<RevisaoVideo[]>(`/api/canais/${encodeURIComponent(canalId)}/videos/${encodeURIComponent(videoId)}/revisoes`);
  const identidade = videoId === 'jvc-ep004' ? 'EP04 — Quanto custa começar' : dados?.[0]?.titulo ?? videoId;
  const previews = dados?.[0]?.artefatos.filter(a => a.papel === 'preview' && a.estado === 'disponivel') ?? [];
  const previewPrincipal = previews.find(a => /som|sound/i.test(`${a.id} ${a.versao} ${a.caminho}`)) ?? previews[0];
  const previewsAlternativos = previews.filter(a => a.id !== previewPrincipal?.id);
  return <section className="review-page"><a className="review-back" href="#/canais">← Biblioteca de Canais</a>
    <header className="review-heading"><div><p className="review-kicker">JARDIM VERTICAL · EPISÓDIO</p><h1>{identidade}</h1>
      <p>{dados?.[0]?.etapa ?? 'Produção'} · Longform · MORPH · {videoId}</p><small>Título comercial: {dados?.[0]?.titulo ?? 'ainda não registrado'}</small></div></header>
    {erro && <p role="alert" className="review-notice">{erro}</p>}
    {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Carregando biblioteca…</p>}
    {dados?.length ? <><section className="review-section"><h2>Etapas reais</h2><div className="review-stage-list">{dados.map(r => <a className="review-stage" key={r.id} href={rotaRevisao(r.id)}>
      <span className="review-stage-dot" aria-hidden /><span><strong>{r.etapa}</strong><small>{r.versao} · {new Date(r.criada_em).toLocaleDateString('pt-BR')}</small></span><EstadoChip revisao={r} />
    </a>)}</div></section>
    {dados[0] && <EstadosIndependentes revisao={dados[0]} />}
    {dados[0] && <section className="review-section"><h2>Entregáveis da versão mais recente</h2><div className="review-artifacts">{[previewPrincipal, ...dados[0].artefatos.filter(a => a.papel === 'locucao' || a.papel === 'contact_sheet')].filter((a): a is ArtefatoRevisao => Boolean(a)).map(a => <Artifact key={a.id} review={dados[0]!} artifact={a} zoom={1} onZoom={() => {}} />)}</div>
      {previewsAlternativos.length > 0 && <details className="review-technical"><summary>Variações técnicas e arquivos auxiliares · {previewsAlternativos.length}</summary><ul>{previewsAlternativos.map(a => <li key={a.id}><a href={`/api/revisoes/${encodeURIComponent(dados[0]!.id)}/artefatos/${encodeURIComponent(a.id)}`} target="_blank" rel="noreferrer">{a.versao} · arquivo preservado</a></li>)}</ul></details>}
      <a className="review-primary" href={rotaRevisao(dados[0].id)}>Revisar {dados[0].versao}</a></section>}</>
      : dados && <p className="review-empty">Nenhuma etapa foi indexada para este vídeo.</p>}
  </section>;
}

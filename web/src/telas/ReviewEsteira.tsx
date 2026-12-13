import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Film, LoaderCircle, MessageSquare, ShieldAlert } from 'lucide-react';
import type {
  CorpoDecisao,
  CorpoFeedback,
  DecisaoReviewEsteira,
  EntradaReview,
  FeedbackAnotado,
  LinkRevisao,
  PreviaManifesto,
  SituacaoEntrada,
} from '../../../shared/morph-review';
import { rotasReviewEsteira } from '../../../shared/morph-review';
import { rotaFilaMorph, rotaRevisaoMorph } from '../lib/rota';
import '../estilos/revisao.css';

interface RevisaoMorph {
  id: string;
  seq: number;
  parentId: string | null;
  origin: 'MANUAL' | 'IA' | 'RESTAURACAO' | 'IMPORTACAO';
  canal: string;
  episodio: string;
  autor: string;
  criadoEm: string;
  nota: string | null;
  restauradaDe: string | null;
  hash: string;
  integra: boolean;
}

interface CenaTimeline {
  id: string;
  titulo?: string;
}

interface TimelineMorph {
  cenas?: CenaTimeline[];
}

interface DecisaoRegistrada {
  id: number;
  decisao: DecisaoReviewEsteira;
  autor: string;
  nota: string | null;
  criadoEm: string;
  hash: string;
}

interface RespostaFila {
  canal: string;
  episodio: string;
  cabeca: { id: string; hash: string } | null;
  entradas: EntradaReview[];
}

interface RespostaRevisaoMorph {
  link: LinkRevisao;
  revisao: RevisaoMorph;
  timeline: TimelineMorph | null;
  atual: boolean;
  cabeca: { id: string; hash: string } | null;
  decisoes: DecisaoRegistrada[];
  feedback: FeedbackAnotado[];
  entradas: EntradaReview[];
}

interface ErroApi {
  erro?: string;
  codigo?: string;
  hash?: string;
  atual?: { id: string; hash: string } | null;
}

const rotulosSituacao: Record<SituacaoEntrada, string> = {
  pendente: 'Pendente',
  aprovada: 'Aprovada',
  ajuste: 'Pedir ajustes',
  reprovada: 'Reprovada',
  superada: 'Superada',
  adulterada: 'Adulterada',
};

const rotulosDecisao: Record<DecisaoReviewEsteira, string> = {
  aprovada: 'Aprovar',
  ajuste: 'Pedir ajustes',
  reprovada: 'Reprovar',
};

const formatarTempo = (segundos: number) => {
  const s = Math.max(0, Math.floor(segundos));
  const min = Math.floor(s / 60);
  const seg = s % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
};

const curto = (hash: string) => hash.slice(0, 12);

async function lerJson<T>(url: string, opcoes?: RequestInit): Promise<T> {
  const resposta = await fetch(url, opcoes);
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const err = new Error((corpo as ErroApi).erro ?? 'Falha na requisição.') as Error & ErroApi & { status: number };
    err.status = resposta.status;
    err.codigo = (corpo as ErroApi).codigo;
    err.hash = (corpo as ErroApi).hash;
    err.atual = (corpo as ErroApi).atual;
    throw err;
  }
  return corpo as T;
}

function SituacaoChip({ situacao }: { situacao: SituacaoEntrada }) {
  const state = situacao === 'pendente' ? 'aguardando_revisao' : situacao === 'reprovada' || situacao === 'adulterada' ? 'reprovada' : situacao;
  return (
    <span className="review-chip" data-state={state}>
      {rotulosSituacao[situacao]}
    </span>
  );
}

function CartaoPrevia480p({
  canal,
  episodio,
  entrada,
  videoRef,
}: {
  canal: string;
  episodio: string;
  entrada: EntradaReview;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}) {
  const previa: PreviaManifesto | null = entrada.previa;
  if (!previa) return null;
  const src = `${rotasReviewEsteira.base}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/entradas/${entrada.id}/previa`;
  return (
    <section className="review-artifact review-preview" aria-label="Prévia 480p">
      <div className="review-artifact-title">
        <div>
          <p className="review-kicker">ETAPA {entrada.etapa.toUpperCase()} · {previa.altura}P</p>
          <h3>Prévia 480p verificada</h3>
        </div>
        <Film size={19} aria-hidden />
      </div>
      <video ref={videoRef} controls preload="metadata" playsInline src={src} aria-label={`Prévia 480p ${entrada.revisaoId}`} />
      <div className="morph-previa-meta">
        <span><CheckCircle2 size={14} aria-hidden /> Narração</span>
        <span><CheckCircle2 size={14} aria-hidden /> Animação</span>
        <span><CheckCircle2 size={14} aria-hidden /> Sound design</span>
        <span>Áudio {previa.audio.codec} · {previa.audio.canais}ch · {previa.audio.picoDb} dBFS</span>
        <span>Duração {formatarTempo(previa.duracaoS)}</span>
        <span className="morph-hash">SHA {curto(previa.sha256)}</span>
      </div>
    </section>
  );
}

interface CanalMorphResumo {
  id: string;
  nome: string;
}

interface EpisodioMorphResumo {
  episodio: string;
  titulo: string;
}

export function FilaEsteiraResumo() {
  const [itens, setItens] = useState<{ canal: string; canalNome: string; episodio: string; titulo: string }[]>([]);

  useEffect(() => {
    let ativo = true;
    void lerJson<{ canais: CanalMorphResumo[] }>('/api/morph/arquivos/canais')
      .then(async ({ canais }) => {
        const grupos = await Promise.all(
          canais.map(async c => {
            try {
              const { episodios } = await lerJson<{ episodios: EpisodioMorphResumo[] }>(
                `/api/morph/arquivos/canais/${encodeURIComponent(c.id)}/episodios`,
              );
              return episodios.map(ep => ({
                canal: c.id,
                canalNome: c.nome,
                episodio: ep.episodio,
                titulo: ep.titulo,
              }));
            } catch {
              return [];
            }
          }),
        );
        if (ativo) setItens(grupos.flat());
      })
      .catch(() => undefined);
    return () => { ativo = false; };
  }, []);

  if (!itens.length) return null;
  return (
    <section className="review-section" aria-label="Fila da esteira MORPH">
      <h2>Esteira MORPH · Filas por episódio</h2>
      <div className="review-grid">
        {itens.map(item => (
          <article className="review-card" key={`${item.canal}:${item.episodio}`}>
            <div className="review-card-top">
              <span>{item.canalNome}</span>
              <span className="review-chip">Esteira</span>
            </div>
            <h3>
              <a href={rotaFilaMorph(item.canal, item.episodio)}>{item.titulo || item.episodio}</a>
            </h3>
            <div className="review-card-bottom">
              <span>{item.episodio}</span>
              <a href={rotaFilaMorph(item.canal, item.episodio)}>
                Abrir fila da esteira <ArrowUpRight size={15} aria-hidden />
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function PaginaFilaMorph({ canal, episodio }: { canal: string; episodio: string }) {
  const [dados, setDados] = useState<RespostaFila | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    const url = `${rotasReviewEsteira.base}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/fila`;
    void lerJson<RespostaFila>(url)
      .then(v => { if (ativo) { setDados(v); setErro(null); } })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Falha ao carregar fila.'); });
    return () => { ativo = false; };
  }, [canal, episodio]);

  return (
    <section className="review-page">
      <a className="review-back" href="#/revisao">← Review Center</a>
      <header className="review-heading">
        <div>
          <p className="review-kicker">ESTEIRA MORPH · FILA DE REVISÃO</p>
          <h1>{episodio}</h1>
          <p>{canal}{dados?.cabeca ? ` · Atual: ${dados.cabeca.id} (${curto(dados.cabeca.hash)})` : ''}</p>
        </div>
      </header>
      {erro && <p role="alert" className="review-notice">{erro}</p>}
      {!dados && !erro && <p className="review-loading"><LoaderCircle className="spin" size={18} /> Carregando fila…</p>}
      {dados && !dados.entradas.length && <p className="review-empty">Nenhuma revisão enviada pela esteira para este episódio.</p>}
      {dados && dados.entradas.length > 0 && (
        <div className="review-grid">
          {dados.entradas.map(entrada => (
            <article className="review-card" key={entrada.id}>
              <div className="review-card-top">
                <span>{entrada.etapa} · {entrada.revisaoId}</span>
                <SituacaoChip situacao={entrada.situacao} />
              </div>
              <h2>
                <a href={rotaRevisaoMorph(canal, episodio, entrada.revisaoId, entrada.hash)}>
                  Revisão {entrada.revisaoId}
                </a>
              </h2>
              <p className="morph-hash">Hash: {curto(entrada.hash)}</p>
              <p>{new Date(entrada.criadoEm).toLocaleString('pt-BR')}{entrada.registradoPor ? ` · por ${entrada.registradoPor}` : ''}</p>
              {entrada.previa && <p>Prévia {entrada.previa.altura}p · {formatarTempo(entrada.previa.duracaoS)}</p>}
              {entrada.atual && (
                <p>
                  Superada por <a href={rotaRevisaoMorph(canal, episodio, entrada.atual.id, entrada.atual.hash)}>{entrada.atual.id}</a>
                </p>
              )}
              <div className="review-card-bottom">
                <span>{entrada.decisao ? `${rotulosSituacao[entrada.decisao.decisao]} por ${entrada.decisao.autor}` : 'Sem decisão'}</span>
                <a href={rotaRevisaoMorph(canal, episodio, entrada.revisaoId, entrada.hash)}>
                  Abrir revisão exata <ArrowUpRight size={15} aria-hidden />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function PaginaRevisaoMorph({
  canal,
  episodio,
  referencia,
  hashEsperado,
}: {
  canal: string;
  episodio: string;
  referencia: string;
  hashEsperado?: string;
}) {
  const [dados, setDados] = useState<RespostaRevisaoMorph | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [conflitoAtual, setConflitoAtual] = useState<{ id: string; hash: string } | null>(null);
  const [avisoSucesso, setAvisoSucesso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const [texto, setTexto] = useState('');
  const [cena, setCena] = useState('');
  const [timecodeS, setTimecodeS] = useState('');
  const [posX, setPosX] = useState('');
  const [posY, setPosY] = useState('');

  const [decisaoPendente, setDecisaoPendente] = useState<DecisaoReviewEsteira | null>(null);
  const [notaDecisao, setNotaDecisao] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const textoId = useId();
  const base = `${rotasReviewEsteira.base}/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`;

  const carregar = useCallback(async () => {
    try {
      const res = await lerJson<RespostaRevisaoMorph>(`${base}/revisoes/${encodeURIComponent(referencia)}`);
      setDados(res);
      setErroCarga(null);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Revisão indisponível.');
    }
  }, [base, referencia]);

  useEffect(() => {
    let ativo = true;
    void lerJson<RespostaRevisaoMorph>(`${base}/revisoes/${encodeURIComponent(referencia)}`)
      .then(res => { if (ativo) { setDados(res); setErroCarga(null); } })
      .catch(e => { if (ativo) setErroCarga(e instanceof Error ? e.message : 'Revisão indisponível.'); });
    return () => { ativo = false; };
  }, [base, referencia]);

  if (!dados) {
    return (
      <section className="review-page">
        <a className="review-back" href={rotaFilaMorph(canal, episodio)}>← Fila do episódio</a>
        <p role={erroCarga ? 'alert' : 'status'} className={erroCarga ? 'review-notice' : 'review-loading'}>
          {erroCarga ?? 'Carregando revisão exata…'}
        </p>
      </section>
    );
  }

  const { revisao, timeline, atual, cabeca, decisoes, feedback, entradas } = dados;
  const hashDivergente = Boolean(hashEsperado && hashEsperado !== revisao.hash);
  const hashEnvio = hashEsperado ?? revisao.hash;
  const previaEntrada = entradas.find(e => e.previa !== null) ?? null;
  const cenas = timeline?.cenas ?? [];
  const bloqueadaIntegridade = !revisao.integra;

  function capturarTempoVideo() {
    if (!videoRef.current) return;
    setTimecodeS(String(Math.round(videoRef.current.currentTime * 10) / 10));
  }

  function irParaTempo(s: number) {
    if (!videoRef.current) return;
    videoRef.current.currentTime = s;
    void videoRef.current.play?.().catch(() => undefined);
  }

  async function enviarFeedback(event: React.FormEvent) {
    event.preventDefault();
    if (!texto.trim() || ocupado) return;
    setOcupado(true);
    setErroAcao(null);
    setConflitoAtual(null);
    setAvisoSucesso(null);
    try {
      const corpo: CorpoFeedback = { hash: hashEnvio, texto: texto.trim() };
      if (cena) corpo.cena = cena;
      if (timecodeS !== '') corpo.timecodeS = Number(timecodeS);
      if (posX !== '' && posY !== '') {
        corpo.posX = Number(posX);
        corpo.posY = Number(posY);
      }
      await lerJson(`${base}/revisoes/${encodeURIComponent(revisao.id)}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Painel': '1' },
        body: JSON.stringify(corpo),
      });
      setTexto('');
      setTimecodeS('');
      setPosX('');
      setPosY('');
      setAvisoSucesso('Comentário registrado neste hash.');
      await carregar();
    } catch (e) {
      const err = e as Error & ErroApi;
      setErroAcao(err.message);
      if (err.atual) setConflitoAtual(err.atual);
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarDecisao() {
    if (!decisaoPendente || ocupado) return;
    setOcupado(true);
    setErroAcao(null);
    setConflitoAtual(null);
    setAvisoSucesso(null);
    try {
      const corpo: CorpoDecisao = {
        hash: hashEnvio,
        decisao: decisaoPendente,
        confirmado: true,
        ...(notaDecisao.trim() ? { nota: notaDecisao.trim() } : {}),
        ...(previaEntrada ? { etapa: previaEntrada.etapa } : {}),
      };
      const res = await lerJson<{ memoria?: string }>(`${base}/revisoes/${encodeURIComponent(revisao.id)}/decisoes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Painel': '1' },
        body: JSON.stringify(corpo),
      });
      setDecisaoPendente(null);
      setNotaDecisao('');
      setAvisoSucesso(`Decisão "${rotulosDecisao[corpo.decisao]}" registrada${res.memoria === 'registrada' ? ' e enviada à Memória Criativa' : ''}.`);
      await carregar();
    } catch (e) {
      const err = e as Error & ErroApi;
      setErroAcao(err.message);
      if (err.atual) setConflitoAtual(err.atual);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="review-page">
      <a className="review-back" href={rotaFilaMorph(canal, episodio)}>← Fila do episódio</a>
      <header className="review-heading">
        <div>
          <p className="review-kicker">REVISÃO IMUTÁVEL · {revisao.origin}</p>
          <h1>{episodio} · {revisao.id}</h1>
          <p>{canal} · por {revisao.autor} · {new Date(revisao.criadoEm).toLocaleString('pt-BR')}</p>
          <small className="morph-hash">Hash exato: {revisao.hash}</small>
        </div>
        <span className="review-chip" data-state={atual ? 'aguardando_revisao' : 'substituida'}>
          {atual ? 'Revisão atual' : 'Superada'}
        </span>
      </header>

      {bloqueadaIntegridade && (
        <p className="review-notice" role="alert">
          <ShieldAlert size={16} aria-hidden /> Revisão adulterada: feedback e decisões bloqueados.
        </p>
      )}

      {hashDivergente && (
        <div className="review-notice" role="alert">
          O hash da URL ({curto(hashEsperado!)}) diverge desta revisão ({curto(revisao.hash)}).{' '}
          <a href={rotaRevisaoMorph(canal, episodio, revisao.id, revisao.hash)}>Abrir link exato</a>
        </div>
      )}

      {!atual && cabeca && (
        <div className="review-exact" role="status">
          <span>
            Esta revisão foi superada por <a href={rotaRevisaoMorph(canal, episodio, cabeca.id, cabeca.hash)}>{cabeca.id}</a>.
            Comentários continuam presos a este hash, mas decisões valem apenas na revisão atual.
          </span>
        </div>
      )}

      {previaEntrada && <CartaoPrevia480p canal={canal} episodio={episodio} entrada={previaEntrada} videoRef={videoRef} />}

      {cenas.length > 0 && (
        <section className="review-section">
          <h2>Cenas da timeline ({cenas.length})</h2>
          <div className="morph-cenas">
            {cenas.map(c => (
              <button
                key={c.id}
                type="button"
                className={`review-file${cena === c.id ? ' morph-cena-ativa' : ''}`}
                onClick={() => setCena(atualCena => atualCena === c.id ? '' : c.id)}
              >
                {c.id}{c.titulo ? ` · ${c.titulo}` : ''}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="review-section review-artifact">
        <div className="review-artifact-title">
          <h2>Feedback preso ao hash</h2>
          <MessageSquare size={18} aria-hidden />
        </div>

        {erroAcao && (
          <div className="review-notice" role="alert">
            <p>{erroAcao}</p>
            {conflitoAtual && (
              <a href={rotaRevisaoMorph(canal, episodio, conflitoAtual.id, conflitoAtual.hash)}>
                Ir para a revisão atual ({conflitoAtual.id})
              </a>
            )}
          </div>
        )}
        {avisoSucesso && <p className="review-exact" role="status">{avisoSucesso}</p>}

        {feedback.length > 0 ? (
          <ul className="morph-feedback-list">
            {feedback.map(item => (
              <li key={item.id} className="morph-feedback-item">
                <div className="morph-feedback-head">
                  <strong>{item.autor}</strong>
                  <span>{new Date(item.criadoEm).toLocaleString('pt-BR')}</span>
                </div>
                <p>{item.texto}</p>
                <div className="morph-feedback-tags">
                  {item.cena && <span>Cena: {item.cena}</span>}
                  {item.posX !== null && item.posY !== null && (
                    <span>Posição: {Math.round(item.posX * 100)}%, {Math.round(item.posY * 100)}%</span>
                  )}
                  {item.timecodeS !== null && (
                    <button type="button" className="morph-timecode-btn" onClick={() => irParaTempo(item.timecodeS!)}>
                      @ {formatarTempo(item.timecodeS)}
                    </button>
                  )}
                  <span className="morph-hash">#{curto(item.hash)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="review-empty">Nenhum comentário neste hash ainda.</p>
        )}

        {!bloqueadaIntegridade && (
          <form className="morph-form" onSubmit={enviarFeedback}>
            <div className="morph-ancoras-grid">
              <label>
                Cena
                <select value={cena} onChange={e => setCena(e.target.value)}>
                  <option value="">Geral</option>
                  {cenas.map(c => <option key={c.id} value={c.id}>{c.id}{c.titulo ? ` — ${c.titulo}` : ''}</option>)}
                </select>
              </label>
              <label>
                Timecode (s)
                <div className="morph-timecode-input">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={timecodeS}
                    onChange={e => setTimecodeS(e.target.value)}
                    placeholder="ex: 4.5"
                  />
                  {previaEntrada && (
                    <button type="button" className="review-file" onClick={capturarTempoVideo}>
                      Usar tempo atual
                    </button>
                  )}
                </div>
              </label>
              <label>
                Posição X (0–1)
                <input type="number" min="0" max="1" step="0.01" value={posX} onChange={e => setPosX(e.target.value)} placeholder="0.50" />
              </label>
              <label>
                Posição Y (0–1)
                <input type="number" min="0" max="1" step="0.01" value={posY} onChange={e => setPosY(e.target.value)} placeholder="0.50" />
              </label>
            </div>
            <label htmlFor={textoId}>Comentário</label>
            <textarea
              id={textoId}
              rows={3}
              required
              maxLength={4000}
              value={texto}
              onChange={e => setTexto(e.target.value)}
              placeholder="Escreva seu comentário preso a este hash…"
            />
            <button type="submit" className="review-primary" disabled={ocupado || !texto.trim()}>
              Registrar comentário
            </button>
          </form>
        )}
      </section>

      <section className="review-section review-artifact">
        <h2>Decisão da revisão</h2>
        {decisoes.length > 0 && (
          <ul className="morph-feedback-list">
            {decisoes.map(d => (
              <li key={d.id} className="morph-feedback-item">
                <div className="morph-feedback-head">
                  <strong>{rotulosSituacao[d.decisao]} · {d.autor}</strong>
                  <span>{new Date(d.criadoEm).toLocaleString('pt-BR')}</span>
                </div>
                {d.nota && <p>{d.nota}</p>}
              </li>
            ))}
          </ul>
        )}
        {atual && !bloqueadaIntegridade && (
          <div className="morph-decisao-box">
            <label>
              Nota da decisão (opcional)
              <input
                type="text"
                maxLength={1000}
                value={notaDecisao}
                onChange={e => setNotaDecisao(e.target.value)}
                placeholder="Resumo da decisão…"
              />
            </label>
            <div className="morph-decisao-botoes">
              {(['aprovada', 'ajuste', 'reprovada'] as const).map(op => (
                <button
                  key={op}
                  type="button"
                  className={op === 'aprovada' ? 'review-primary' : 'review-file'}
                  disabled={ocupado}
                  onClick={() => setDecisaoPendente(op)}
                >
                  {rotulosDecisao[op]}
                </button>
              ))}
            </div>
            {decisaoPendente && (
              <div className="morph-confirmacao" role="region" aria-label="Confirmar decisão">
                <p>
                  Confirmar <strong>{rotulosDecisao[decisaoPendente]}</strong> no hash <code>{curto(hashEnvio)}</code>?
                </p>
                <div className="morph-decisao-botoes">
                  <button type="button" className="review-primary" disabled={ocupado} onClick={() => void confirmarDecisao()}>
                    Confirmar decisão
                  </button>
                  <button type="button" className="review-file" disabled={ocupado} onClick={() => setDecisaoPendente(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </section>
  );
}

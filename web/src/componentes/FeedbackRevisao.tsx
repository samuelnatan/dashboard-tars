import { useEffect, useId, useRef, useState } from 'react';
import type { AncoraComentario, ArtefatoRevisao, ComentarioRevisao, EntregaDecisao, EscolhaRevisao, RevisaoVideo } from '../dados/contrato';

type Feedback = {
  comentarios: ComentarioRevisao[];
  decisoes: EntregaDecisao[];
  pode_comentar: boolean;
  pode_decidir: boolean;
  test: boolean;
};
const escolhas: Record<EscolhaRevisao, string> = {
  aprovado: 'Aprovar', alteracoes_solicitadas: 'Pedir ajustes', reprovado: 'Reprovar',
};
const estados = { recebido: 'Ack recebido', processado: 'Processada', rejeitado: 'Rejeitada', falhou: 'Falhou no TARS' };
const horario = (at: string) => new Date(at).toLocaleString('pt-BR');
const tipoAncora: Record<AncoraComentario['kind'], string> = {
  geral: 'Comentário geral', secao: 'Seção', trecho: 'Trecho', timestamp: 'Tempo', cena: 'Cena',
};
function tituloAncora(comentario: ComentarioRevisao) {
  switch (comentario.kind) {
    case 'secao': return comentario.anchor.heading;
    case 'trecho': return comentario.anchor.quote;
    case 'timestamp': return comentario.anchor.start;
    case 'cena': return comentario.anchor.scene_id;
    default: return tipoAncora.geral;
  }
}

export function FeedbackRevisao({ revisao, artefato, ancora }: {
  revisao: RevisaoVideo; artefato: ArtefatoRevisao; ancora: string | null;
}) {
  const endpoint = `/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(artefato.id)}/feedback`;
  const [dados, setDados] = useState<Feedback | null>(null);
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<{ secao: string | null; kind: AncoraComentario['kind'] } | null>(null);
  const [valorAncora, setValorAncora] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [escolha, setEscolha] = useState<EscolhaRevisao | null>(null);
  const [requisicao, setRequisicao] = useState('');
  const enviando = useRef(false);
  const comentarioId = useId();
  const confirmacao = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!escolha) return;
    confirmacao.current?.scrollIntoView({ block: 'nearest' });
    cancelar.current?.focus({ preventScroll: true });
  }, [escolha]);

  useEffect(() => {
    const controller = new AbortController();
    const carregar = () => void fetch(endpoint, { signal: controller.signal }).then(async resposta => {
      if (!resposta.ok) throw new Error();
      const dados: Feedback = await resposta.json();
      if (!controller.signal.aborted) setDados(dados);
    }).catch(() => { if (!controller.signal.aborted) setErro('Feedback indisponível.'); });
    carregar();
    const timer = window.setInterval(carregar, 5_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [endpoint]);

  async function enviar(corpo: object) {
    if (enviando.current) return false;
    enviando.current = true;
    setOcupado(true);
    setErro('');
    try {
      const resposta = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1' }, body: JSON.stringify(corpo),
      });
      const retorno = await resposta.json();
      if (!resposta.ok) throw new Error(retorno.erro ?? 'Não foi possível registrar a ação.');
      setDados(retorno);
      return true;
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível registrar a ação.');
      return false;
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  const kind = tipo?.secao === ancora ? tipo.kind : ancora ? 'secao' : 'geral';
  const valor = kind === 'secao' && ancora ? ancora : valorAncora;
  const comentarios = dados?.comentarios ?? [];
  const decisoes = dados?.decisoes ?? [];
  const textoAprovacao = texto.trim() || comentarios.at(-1)?.text.trim() || '';
  const sugerirAprovacao = dados?.pode_decidir && /^aprovado[.!]?$/i.test(textoAprovacao);
  return <div className="review-feedback">
    <h3>Comentários desta versão</h3>
    <p>O comentário fica nesta versão. Ele não registra uma decisão nem notifica a operação.</p>
    {!dados && !erro && <p role="status">Carregando feedback…</p>}
    {dados?.test && <p className="review-notice">Modo de teste · ações operacionais simuladas</p>}
    {erro && <p className="review-notice" role="alert">{erro}</p>}
    {comentarios.length > 0 && <ul className="review-comments">{comentarios.map(comentario => <li key={comentario.id}>
      <strong>{tituloAncora(comentario)}</strong>
      <p>{comentario.text}</p>
    </li>)}</ul>}
    {dados && !comentarios.length && <p>Sem comentários registrados.</p>}
    {dados?.pode_comentar && <form onSubmit={event => {
      event.preventDefault();
      if (texto.trim()) void enviar({ acao: 'comentar', texto, kind, ancora: valor }).then(ok => { if (ok) setTexto(''); });
    }}>
      <label>Vincular comentário <select value={kind} onChange={event => {
        setTipo({ secao: ancora, kind: event.target.value as AncoraComentario['kind'] });
        setValorAncora('');
      }}>
        {Object.entries(tipoAncora).map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
      </select></label>
      {kind !== 'geral' && (kind === 'secao' && ancora ? <p>{ancora}</p> : <label>{tipoAncora[kind]}
        <input value={valorAncora} onChange={event => setValorAncora(event.target.value)}
          required maxLength={kind === 'trecho' ? 4000 : 512}
          placeholder={kind === 'timestamp' ? '00:00:00.000' : undefined}
          pattern={kind === 'timestamp' ? '[0-9]{2}:[0-5][0-9]:[0-5][0-9]\\.[0-9]{3}' : undefined} />
      </label>)}
      <label htmlFor={comentarioId}>Comentário</label>
      <textarea id={comentarioId} value={texto} onChange={event => setTexto(event.target.value)} maxLength={4000} rows={3} required />
      {sugerirAprovacao && <p role="status">Para formalizar a aprovação, selecione Aprovar e confirme a decisão.</p>}
      <button type="submit" className="review-secondary" disabled={ocupado || !texto.trim()}>Registrar comentário</button>
    </form>}
    {dados?.pode_decidir && revisao.manifesto_sha256 && <section className="review-final" aria-label="Decisão final da revisão">
      <h4>Decisão final {revisao.gate && `· ${revisao.gate}`}</h4>
      {escolha ? <div ref={confirmacao} className="review-confirmation" role="group" aria-label="Confirmar decisão final">
        <p><strong>{escolhas[escolha]}</strong> · {revisao.versao} · <code>{revisao.id}</code></p>
        <dl>
          <div><dt>{escolha === 'aprovado' ? 'Próxima etapa prevista' : 'Etapa após aprovação'}</dt><dd>{revisao.roteamento?.next_stage === 'locucao' ? 'Locução' : revisao.roteamento?.next_stage.replaceAll('_', ' ') ?? 'Indisponível'}</dd></div>
          <div><dt>Responsável</dt><dd>{revisao.roteamento?.responsible_bot ?? 'Indisponível'}</dd></div>
          <div><dt>SHA-256 do manifesto</dt><dd><code>{revisao.manifesto_sha256}</code></dd></div>
        </dl>
        <div className="review-decisions">
        <button type="button" className="review-primary" disabled={ocupado}
          onClick={() => void enviar({
            acao: 'decidir', escolha, requisicao, manifesto_sha256: revisao.manifesto_sha256,
          }).then(ok => { if (ok) setEscolha(null); })}>Confirmar decisão</button>
        <button ref={cancelar} type="button" className="review-secondary" disabled={ocupado} onClick={() => setEscolha(null)}>Cancelar</button>
        </div>
      </div> : <div className="review-decisions">{(Object.keys(escolhas) as EscolhaRevisao[]).map(item => <button key={item} type="button"
        className={item === 'aprovado' ? 'review-primary' : 'review-secondary'}
        disabled={ocupado || (!!texto.trim() && !(item === 'aprovado' && sugerirAprovacao)) ||
          (item !== 'aprovado' && !comentarios.length)}
        onClick={() => { setEscolha(item); setRequisicao(crypto.randomUUID()); }}>{escolhas[item]}</button>)}</div>}
    </section>}
    {decisoes.map(decisao => <section className="review-decision" key={decisao.id}>
      <h4>Entrega da decisão</h4>
      <p>{escolhas[decisao.decision]} · <code>{decisao.id}</code></p>
      <ol>
        {decisao.registrada_em ? <li>Registrada · {horario(decisao.registrada_em)}</li> : <li>Gravação do arquivo pendente</li>}
        {decisao.falha_em && <li>Falha de envio · {horario(decisao.falha_em)}{decisao.proxima_tentativa_em && ` · próxima tentativa ${horario(decisao.proxima_tentativa_em)}`}</li>}
        {decisao.enviada_em && <li>Enviada · {horario(decisao.enviada_em)}</li>}
        {decisao.ack?.history.map((item, indice) => <li key={indice}>{estados[item.status]} · {horario(item.at)}</li>)}
      </ol>
      {decisao.sem_confirmacao && <p>Enviada, sem confirmação do TARS.</p>}
      {decisao.ack?.reason && <p>{decisao.ack.failed_step && `${decisao.ack.failed_step.replaceAll('_', ' ')} · `}{decisao.ack.reason}</p>}
      {!!decisao.ack?.actions.length && <ul>{decisao.ack.actions.map((acao, indice) => <li key={indice}>
        {acao.kind.replaceAll('_', ' ')} · {acao.status}{acao.target ? ` · ${acao.target}` : ''}
      </li>)}</ul>}
      {(decisao.estado === 'falha_envio' || decisao.sem_confirmacao) && !decisao.ack && dados?.pode_comentar && <button type="button" disabled={ocupado}
        className="review-secondary" onClick={() => void enviar({ acao: 'reenviar', id: decisao.id })}>Reenviar decisão</button>}
    </section>)}
  </div>;
}

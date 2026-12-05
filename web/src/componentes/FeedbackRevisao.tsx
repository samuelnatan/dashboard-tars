import { useEffect, useState } from 'react';
import type { ArtefatoRevisao, ComentarioRevisao, EntregaDecisao, EscolhaRevisao, RevisaoVideo } from '../dados/contrato';

type Feedback = {
  comentarios: ComentarioRevisao[];
  decisoes: EntregaDecisao[];
  pode_comentar: boolean;
  pode_decidir: boolean;
  test: boolean;
};
const escolhas: Record<EscolhaRevisao, string> = {
  aprovado: 'Aprovar', alteracoes_solicitadas: 'Solicitar alterações', reprovado: 'Reprovar',
};
const estados = { recebido: 'Ack recebido', processado: 'Processada', rejeitado: 'Rejeitada', falhou: 'Falhou no TARS' };
const horario = (at: string) => new Date(at).toLocaleString('pt-BR');

export function FeedbackRevisao({ revisao, artefato, ancora }: {
  revisao: RevisaoVideo; artefato: ArtefatoRevisao; ancora: string | null;
}) {
  const endpoint = `/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(artefato.id)}/feedback`;
  const [dados, setDados] = useState<Feedback | null>(null);
  const [texto, setTexto] = useState('');
  const [geral, setGeral] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [escolha, setEscolha] = useState<EscolhaRevisao | null>(null);
  const [requisicao, setRequisicao] = useState('');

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
    } finally { setOcupado(false); }
  }

  const heading = geral ? null : ancora;
  const comentarios = dados?.comentarios ?? [];
  const decisoes = dados?.decisoes ?? [];
  return <div className="review-feedback">
    <h3>Comentários desta versão</h3>
    {!dados && !erro && <p role="status">Carregando feedback…</p>}
    {dados?.test && <p className="review-notice">Modo de teste · ações operacionais simuladas</p>}
    {erro && <p className="review-notice" role="alert">{erro}</p>}
    {comentarios.length > 0 && <ul className="review-comments">{comentarios.map(comentario => <li key={comentario.id}>
      <strong>{comentario.anchor && 'heading' in comentario.anchor ? comentario.anchor.heading : 'Comentário geral'}</strong>
      <p>{comentario.text}</p>
    </li>)}</ul>}
    {dados && !comentarios.length && <p>Sem comentários registrados.</p>}
    {dados?.pode_comentar && <form onSubmit={event => {
      event.preventDefault();
      if (texto.trim()) void enviar({ acao: 'comentar', texto, heading }).then(ok => { if (ok) setTexto(''); });
    }}>
      {ancora && <label><input type="checkbox" checked={geral} onChange={event => setGeral(event.target.checked)} /> Comentário geral</label>}
      <label htmlFor="comentario-revisao">{heading ? `Comentar seção · ${heading}` : 'Comentário geral'}</label>
      <textarea id="comentario-revisao" value={texto} onChange={event => setTexto(event.target.value)} maxLength={4000} rows={3} required />
      <button type="submit" className="review-secondary" disabled={ocupado || !texto.trim()}>Registrar comentário</button>
    </form>}
    {dados?.pode_decidir && <div className="review-decisions">
      {escolha ? <>
        <p>Confirmar {escolhas[escolha].toLowerCase()} para <strong>{revisao.versao}</strong>?</p>
        <button type="button" className="review-primary" disabled={ocupado}
          onClick={() => void enviar({
            acao: 'decidir', escolha, requisicao, manifesto_sha256: revisao.manifesto_sha256,
          }).then(ok => { if (ok) setEscolha(null); })}>Confirmar decisão</button>
        <button type="button" className="review-secondary" disabled={ocupado} onClick={() => setEscolha(null)}>Cancelar</button>
      </> : (Object.keys(escolhas) as EscolhaRevisao[]).map(item => <button key={item} type="button"
        className={item === 'aprovado' ? 'review-primary' : 'review-secondary'}
        disabled={ocupado || !!texto.trim() || (item !== 'aprovado' && !comentarios.length)}
        onClick={() => { setEscolha(item); setRequisicao(crypto.randomUUID()); }}>{escolhas[item]}</button>)}
    </div>}
    {decisoes.map(decisao => <section className="review-decision" key={decisao.id}>
      <h4>Entrega da decisão</h4>
      <p>{escolhas[decisao.decision]} · <code>{decisao.id}</code></p>
      <ol>
        {decisao.registrada_em ? <li>Registrada · {horario(decisao.registrada_em)}</li> : <li>Gravação do arquivo pendente</li>}
        {decisao.falha_em && <li>Falha de envio · {horario(decisao.falha_em)}</li>}
        {decisao.enviada_em && <li>Enviada · {horario(decisao.enviada_em)}</li>}
        {decisao.ack?.history.map((item, indice) => <li key={indice}>{estados[item.status]} · {horario(item.at)}</li>)}
      </ol>
      {decisao.ack?.reason && <p>{decisao.ack.reason}</p>}
      {!!decisao.ack?.actions.length && <ul>{decisao.ack.actions.map((acao, indice) => <li key={indice}>
        {acao.kind.replaceAll('_', ' ')} · {acao.status}{acao.target ? ` · ${acao.target}` : ''}
      </li>)}</ul>}
      {decisao.estado === 'falha_envio' && !decisao.ack && dados?.pode_comentar && <button type="button" disabled={ocupado}
        className="review-secondary" onClick={() => void enviar({ acao: 'reenviar', id: decisao.id })}>Reenviar decisão</button>}
    </section>)}
  </div>;
}

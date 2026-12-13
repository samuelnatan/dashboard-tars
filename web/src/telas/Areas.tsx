import { AvisoFonte } from '../componentes/AvisoFonte';
import { CartaoTarefa } from '../componentes/CartaoTarefa';
import { usePainel } from '../dados/painel';
import type { LeituraBrain } from '../dados/contrato';
import { caminhos, type Rota } from '../lib/rota';
import { useAgora } from '../lib/useAgora';
import '../estilos/areas.css';

function FonteArea({ leitura }: { leitura?: LeituraBrain<unknown> }) {
  const { estado, fonte } = usePainel();
  if (fonte === 'mock') return <p role="status">Modo demonstração. Abra o painel conectado ao servidor para consultar esta área.</p>;
  if (leitura?.erro) return <p className="aviso-fonte" role="status">
    {leitura.dados ? 'TARS-BRAIN indisponível. Mostrando a última leitura desta área.' : 'Não foi possível ler esta área no TARS-BRAIN.'}
  </p>;
  if (leitura && estado?.saude.brain.estado === 'atrasado' && !estado.brain?.canais.erro && !estado.brain?.lowticket.erro) {
    return <p role="status">Mostrando a última leitura enquanto o TARS-BRAIN sincroniza.</p>;
  }
  if (!leitura && estado?.saude.brain.estado === 'atrasado') return <p role="status">Aguardando a primeira leitura do TARS-BRAIN.</p>;
  return !leitura ? <AvisoFonte fonte="brain" bloco="dados da área" /> : null;
}

function Demandas({ area, projetoId }: { area: 'canais' | 'lowticket'; projetoId?: string | null }) {
  const { estado } = usePainel();
  const agora = useAgora(60_000);
  if (!estado) return null;
  const projetos = estado.projetos.filter(p => p.area_id === area && (projetoId === undefined || p.id === projetoId));
  const porId = new Map(projetos.map(p => [p.id, p]));
  const tarefas = estado.tarefas.filter(t => t.projeto_id && porId.has(t.projeto_id) && t.coluna_painel && t.coluna_painel !== 'feito');
  return <section className="area-bloco">
    <h2>Demandas abertas</h2>
    <AvisoFonte fonte="linear" bloco="demandas" />
    {tarefas.length ? <div className="area-grade">{tarefas.map(t => <CartaoTarefa key={t.id} tarefa={t}
      projeto={porId.get(t.projeto_id!) ?? null} focoS={t.foco_total_s} emFoco={estado.foco_ativo?.tarefa_id === t.id} agora={agora} />)}</div>
      : estado.saude.linear.estado === 'ok' && <p>{projetos.length ? 'Sem demandas abertas no Linear.' : 'Sem projeto vinculado no Linear.'}</p>}
  </section>;
}

function Voltar({ area, nome }: { area: Rota; nome: string }) {
  return <a className="area-voltar" href={caminhos[area]}>← {nome}</a>;
}

export function CanaisResumo({ id }: { id: string }) {
  const { estado } = usePainel();
  const leitura = estado?.brain?.canais;
  const canal = leitura?.dados?.piloto;
  const catalogo = leitura?.dados?.catalogo ?? [];
  const outro = catalogo.find(item => item.id === id);
  const projeto = estado?.projetos.find(p => p.area_id === 'canais' && p.nome === canal?.workspace);
  const ep = canal?.episodio;
  const producao = ep?.producao === 'finalizado' ? 'Produção finalizada' : ep?.producao?.replaceAll('_', ' ');
  const publicacao = ep?.publicado ? 'Publicação confirmada' : 'Publicação sem confirmação';
  return <div className="area-tela">
    {id && <Voltar area="canais" nome="Canais" />}
    {id ? <h1>{canal?.id === id ? canal.nome : outro?.nome ?? 'Canais'}</h1> : <h2>Operação e catálogo</h2>}
    <FonteArea leitura={leitura} />
    {canal && ep && (!id ? <>
      <section className="area-bloco">
        <h2>Pipeline do Jardim Vertical</h2>
        <div className="area-grade">
          {['Pesquisa', 'Criação do canal', 'Produção', 'Publicado'].map((fase, i) => {
            const contemPiloto = (ep.publicado ? 3 : 2) === i;
            return <article className="area-item" key={fase}>
              <h3>{fase}</h3>
              {contemPiloto ? <>
                <a className="area-link" href={caminhos.canais + '/' + canal.id}>{canal.nome}</a>
                <p>{producao} · {publicacao}</p>
              </> : <small>Sem registro nesta etapa</small>}
            </article>;
          })}
        </div>
      </section>
      {catalogo.length > 0 && <section className="area-bloco">
        <h2>Outros canais</h2>
        <div className="area-grade">{catalogo.map(item => <article className="area-item" key={item.id}>
          <h3><a className="area-link" href={caminhos.canais + '/' + item.id}>{item.nome}</a></h3>
          <p>{item.estado?.replaceAll('_', ' ') ?? 'Estado não registrado'}</p>
        </article>)}</div>
      </section>}
      <Demandas area="canais" />
    </> : canal.id === id ? <>
      <section className="area-bloco">
        <h2>{ep.titulo}</h2>
        <p>{[producao, ep.versao, ep.revisao].filter(Boolean).join(' · ')}</p>
        <p>{ep.publicado && ep.url ? <a className="area-link" href={ep.url}>{publicacao} em {ep.data}</a> : publicacao}</p>
        <p>Workspace Orca · {canal.workspace}</p>
        <small>Fonte · TARS-BRAIN / manifesto do EP01</small>
      </section>
      {canal.proximoEpisodio && <section className="area-bloco">
        <h2>Próxima decisão editorial</h2>
        <p><strong>{canal.proximoEpisodio.titulo}</strong></p>
        <p>{canal.proximoEpisodio.decisao}</p>
        <small>Fonte · TARS-BRAIN / esteira editorial do EP02</small>
      </section>}
      <section className="area-bloco">
        <h2>Etapas do piloto</h2>
        <ol className="area-etapas">{canal.fluxo.map(etapa => <li key={etapa.skill}>
          <strong>{etapa.nome}</strong>
          <p>{etapa.evidencia}</p>
          <small><code>{etapa.skill}</code> · {etapa.disponivel ? 'skill encontrada no workspace do canal' : 'skill indisponível'}</small>
        </li>)}</ol>
      </section>
      <section className="area-bloco">
        <h2>Métricas</h2>
        <p>Série de views e inscritos indisponível. Vendas vinculadas dependem de dados do checkout e de uma regra de atribuição.</p>
        {canal.ofertaCta && <p>Oferta no plano de CTA do piloto · <a className="area-link" href={caminhos.lowticket + '/' + canal.ofertaCta}>08 Jardim Vertical</a></p>}
      </section>
      <Demandas area="canais" projetoId={projeto?.id ?? null} />
    </> : outro ? <>
      <section className="area-bloco">
        <h2>Estado no TARS-BRAIN</h2>
        <p>{outro.estado?.replaceAll('_', ' ') ?? 'Estado não registrado'}</p>
      </section>
      <Demandas area="canais" projetoId={outro.projetoId} />
    </> : <p>Canal indisponível nesta área.</p>)}
  </div>;
}

export function LowTicket({ id }: { id: string }) {
  const { estado } = usePainel();
  const leitura = estado?.brain?.lowticket;
  const dados = leitura?.dados;
  const oferta = dados?.ofertas.find(o => o.id === id);
  const historica = dados?.historico.includes(id);
  const piloto = estado?.brain?.canais.dados?.piloto;
  const nomeHistorico = (valor: string) => valor.replaceAll('-', ' ');
  return <div className="area-tela">
    {id && <Voltar area="lowticket" nome="LowTicket" />}
    <h1>{oferta?.nome ?? (historica ? nomeHistorico(id) : 'LowTicket')}</h1>
    <FonteArea leitura={leitura} />
    {dados && (!id ? <>
      <section className="area-bloco">
        <h2>Ofertas na direção atual</h2>
        <p>{dados.ofertas.length} no cadastro do TARS-BRAIN</p>
        <div className="area-grade">{dados.ofertas.map(o => <article className="area-item" key={o.id}>
          <h3><a className="area-link" href={caminhos.lowticket + '/' + o.id}>{o.nome}</a></h3>
          <p>{o.estado?.replaceAll('_', ' ') ?? 'Estado não registrado'}</p>
          {o.versaoDocumentada && <small>Gates documentados em {o.versaoDocumentada}</small>}
        </article>)}</div>
      </section>
      <section className="area-bloco">
        <h2>Vendas e ticket médio</h2>
        <p>Indisponíveis. GGCheckout sem fonte de leitura configurada.</p>
      </section>
      <Demandas area="lowticket" />
      <details className="area-bloco"><summary>Histórico de ofertas ({dados.historico.length})</summary>
        <ul>{dados.historico.map(item => <li key={item}><a className="area-link" href={caminhos.lowticket + '/' + item}>{nomeHistorico(item)}</a></li>)}</ul>
      </details>
    </> : oferta ? <>
      <section className="area-bloco">
        <h2>Cadastro da oferta</h2>
        <p>{oferta.estado?.replaceAll('_', ' ') ?? 'Estado não registrado'}{oferta.versaoCadastro && ' · ' + oferta.versaoCadastro}</p>
        {oferta.proximoPasso && <p>{oferta.proximoPasso}</p>}
        <small>Fonte · TARS-BRAIN / _projeto.md</small>
      </section>
      <section className="area-bloco">
        <h2>Etapas G0–G9</h2>
        {oferta.versaoDocumentada ? <>
          <p>Fonte · TARS-BRAIN / {oferta.versaoDocumentada}/STATUS.md</p>
          {oferta.versaoDocumentada !== oferta.versaoCadastro && <p role="status">A versão documentada difere da versão no cadastro.</p>}
          <dl className="area-gates">{oferta.gates.map(gate => <div key={gate.rotulo}><dt>{gate.rotulo}</dt><dd>{gate.estado}</dd></div>)}</dl>
        </> : <p>Sem evidência de etapas disponível para esta oferta.</p>}
      </section>
      <section className="area-bloco">
        <h2>Funil e origem das vendas</h2>
        <p>Visitas, checkouts, vendas, ticket, PIX e UTMs indisponíveis. A atribuição a canais requer dados e vínculo confirmados.</p>
      </section>
      <Demandas area="lowticket" projetoId={oferta.projetoId} />
    </> : historica ? <section className="area-bloco">
      <h2>Oferta histórica</h2>
      <p>Fonte · TARS-BRAIN / _projeto.md</p>
      {piloto && piloto.ofertaCta === id && <p>Plano de CTA do piloto · <a className="area-link" href={caminhos.canais + '/' + piloto.id}>{piloto.nome}</a></p>}
    </section> : <p>Oferta indisponível nesta área.</p>)}
  </div>;
}

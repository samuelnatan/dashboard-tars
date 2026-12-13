import { useEffect, useState } from 'react';
import { ArrowUpRight, CircleCheck, Film, Inbox } from 'lucide-react';
import type { RevisaoVideo, Tarefa } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { tarefaPessoal } from '../dados/contrato';
import { formatarDia } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';
import { useFoco } from '../lib/useFoco';
import { PainelFoco } from '../componentes/PainelFoco';
import { NovaTarefaPessoal } from '../componentes/NovaTarefaPessoal';
import { CartaoTarefa } from '../componentes/CartaoTarefa';
import { rotaRevisao, rotaVideo } from '../lib/rota';
import '../estilos/revisao.css';

function useRevisoes(url: string) {
  const [revisoes, setRevisoes] = useState<RevisaoVideo[]>([]);
  useEffect(() => {
    let ativo = true;
    const carregar = () => void fetch(url).then(r => r.ok ? r.json() : []).then((dados: RevisaoVideo[]) => { if (ativo) setRevisoes(dados); }).catch(() => {});
    carregar();
    const stream = typeof EventSource === 'undefined' ? null : new EventSource('/api/eventos');
    stream?.addEventListener('revisao.mudou', carregar);
    const timer = window.setInterval(carregar, 30_000);
    return () => { ativo = false; stream?.close(); window.clearInterval(timer); };
  }, [url]);
  return revisoes;
}

function MinhasTarefas({ tarefas }: { tarefas: Tarefa[] }) {
  const { estado } = usePainel();
  const { sessao, focoDaTarefa } = useFoco();
  const agora = useAgora(60_000);
  const pessoais = tarefas.filter(t => tarefaPessoal(t, estado?.label_pessoal));
  const abertas = pessoais.filter(t => t.coluna_painel !== 'feito');
  const inbox = abertas.filter(t => t.coluna_painel === 'a_fazer');
  const hoje = abertas.filter(t => t.prazo && t.prazo.slice(0, 10) <= new Date(agora).toISOString().slice(0, 10));
  const lista = [...new Map([...hoje, ...inbox].map(t => [t.id, t])).values()].slice(0, 5);
  const projetos = new Map((estado?.projetos ?? []).map(p => [p.id, p]));
  return <section className="home-card home-tasks" aria-labelledby="home-tasks-title">
    <header className="home-card-head"><div><p className="home-eyebrow">PESSOAL</p><h2 id="home-tasks-title">Minhas tarefas</h2></div><span className="home-count">{abertas.length}</span></header>
    <NovaTarefaPessoal />
    <nav className="home-tabs" aria-label="Filtros de tarefas"><a href="#/foco">Hoje <span>{hoje.length}</span></a><a href="#/foco">Inbox <span>{inbox.length}</span></a><a href="#/foco">Próximas</a></nav>
    {lista.length ? <ul className="home-task-list">{lista.map(t => <li key={t.id}><CartaoTarefa tarefa={t} projeto={t.projeto_id ? projetos.get(t.projeto_id) ?? null : null} focoS={focoDaTarefa(t)} emFoco={sessao?.tarefa_id === t.id} agora={agora} /></li>)}</ul> : <p className="home-empty"><Inbox size={16}/> Sem tarefas pessoais pendentes.</p>}
    <a className="home-more" href="#/foco">Abrir tarefas e foco <ArrowUpRight size={14}/></a>
  </section>;
}

function Producoes({ revisoes }: { revisoes: RevisaoVideo[] }) {
  const videos = [...new Map(revisoes.map(r => [`${r.canal_id}:${r.video_id}`, r])).values()].slice(0, 4);
  const pendentes = revisoes.filter(r => r.estado === 'aguardando_revisao' && r.decisao_humana);
  return <section className="home-card" aria-labelledby="home-productions-title">
    <header className="home-card-head"><div><p className="home-eyebrow">CONTEÚDO</p><h2 id="home-productions-title">Episódios com entregas</h2></div><a href="#/revisao">Review Center <ArrowUpRight size={14}/></a></header>
    {videos.length ? <ul className="home-productions">{videos.map(r => <li key={r.id}><a className="home-production" href={rotaVideo(r.canal_id, r.video_id)}><span className="home-production-icon"><Film size={17}/></span><span className="home-production-copy"><strong>{r.video_id === 'jvc-ep004' ? 'EP04 — Quanto custa começar' : r.titulo}</strong><small>{r.canal_id} · {r.etapa} · {r.versao}</small></span><span className="home-stage">{r.estado === 'aguardando_revisao' ? 'Revisão' : r.etapa}</span></a></li>)}</ul> : <p className="home-empty">Nenhuma produção indexada.</p>}
    <p className="home-review-count"><CircleCheck size={15}/> {pendentes.length} {pendentes.length === 1 ? 'revisão aguardando' : 'revisões aguardando'}</p>
  </section>;
}

function Recentes({ revisoes }: { revisoes: RevisaoVideo[] }) {
  return <section className="home-card" aria-labelledby="home-recent-title"><header className="home-card-head"><div><p className="home-eyebrow">ENTREGAS</p><h2 id="home-recent-title">Recentes</h2></div><a href="#/recentes">Ver tudo <ArrowUpRight size={14}/></a></header>
    {revisoes.length ? <ul className="home-recent-list">{revisoes.slice(0, 4).map(r => <li key={r.id}><a href={rotaRevisao(r.id)}><span><strong>{r.video_id === 'jvc-ep004' ? 'EP04' : r.video_id} · {r.etapa}</strong><small>{r.versao} · {new Date(r.criada_em).toLocaleDateString('pt-BR')}</small></span><ArrowUpRight size={15}/></a></li>)}</ul> : <p className="home-empty">Nenhuma entrega recente.</p>}
  </section>;
}

export function Home() {
  const { estado } = usePainel();
  const agora = useAgora(60_000);
  const revisoes = useRevisoes('/api/revisoes');
  const recentes = useRevisoes('/api/revisoes-recentes');
  return <div className="tela tela-home home-v2">
    <header className="home-welcome"><div><p className="home-eyebrow">TARS · CENTRAL DE OPERAÇÕES</p><h1>Sua central de operações</h1><p>{formatarDia(new Date(agora))}</p></div><div className="home-live"><span className="ponto"/> Dados atualizados em tempo real</div></header>
    <div className="home-summary" aria-label="Resumo da operação"><div><span>Episódios indexados</span><strong>{new Set(revisoes.map(r => `${r.canal_id}:${r.video_id}`)).size}</strong><small>com entregas registradas</small></div><div><span>Para revisar</span><strong>{revisoes.filter(r => r.estado === 'aguardando_revisao' && r.decisao_humana).length}</strong><small>decisões pendentes</small></div><div><span>Tarefas pessoais</span><strong>{estado?.tarefas.filter(t => tarefaPessoal(t, estado.label_pessoal) && t.coluna_painel !== 'feito').length ?? 0}</strong><small>em aberto</small></div></div>
    <div className="home-dashboard-grid"><div className="home-dashboard-main"><MinhasTarefas tarefas={estado?.tarefas ?? []}/><Producoes revisoes={revisoes}/></div><div className="home-dashboard-side"><PainelFoco/><Recentes revisoes={recentes}/></div></div>
  </div>;
}

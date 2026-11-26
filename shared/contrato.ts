export type AreaId = 'canais' | 'lowticket' | 'engenharia' | 'pessoal';
export interface Area {
  id: AreaId;
  nome: string;
  projetos_linear: string[];
}
export interface Projeto {
  id: string;
  nome: string;
  area_id: AreaId;
}
export type Coluna = 'a_fazer' | 'em_andamento' | 'em_espera' | 'feito';
export interface Tarefa {
  id: string;
  identificador: string;
  titulo: string;
  descricao: string;
  url: string;
  estado: string;
  projeto_id: string | null;
  area_id: AreaId;
  prioridade: number;
  prazo: string | null;
  labels: string[];
  responsavel: string | null;
  relacoes: { bloqueada_por: string[] };
  coluna_painel: Coluna | null;
  agent_ativo: Agent | null;
  foco_total_s: number;
  atualizada_em: string;
}
export interface Agent {
  id: string;
  nome: string;
  tipo: 'bot' | 'worker';
  estado: 'working' | 'blocked' | 'done' | 'idle';
  desde: string | null;
  tarefa_id: string | null;
  workspace: string | null;
  url: string | null;
}
export interface SessaoFoco {
  id: string;
  tarefa_id: string;
  tipo: 'pomodoro' | 'livre';
  duracao_planejada_s: number;
  inicio: string;
  fim: string | null;
  pausas: { inicio: string; fim: string | null }[];
  foco_liquido_s: number;
  resultado: 'concluida' | 'interrompida' | 'descartada' | null;
  nota: string | null;
}
export interface IniciarFoco {
  tarefa_id: string;
  tipo?: SessaoFoco['tipo'];
  duracao_planejada_s?: number;
  mover_para_em_andamento?: boolean;
}
export interface ItemDecisao {
  id: string;
  tipo: 'linear' | 'pergunta' | 'worker_bloqueado';
  titulo: string;
  criado_em: string;
  url: string | null;
  tarefa_id: string | null;
}
export type Fonte = 'linear' | 'orca' | 'brain' | 'painel';
export interface SaudeFonte {
  estado: 'ok' | 'atrasado' | 'erro' | 'desligado';
  aviso: string | null;
}
export type Saude = Record<Exclude<Fonte, 'painel'>, SaudeFonte>;
export interface EtapaPiloto {
  nome: string;
  skill: string;
  disponivel: boolean;
  evidencia: string;
}
export interface Canal {
  id: string;
  nome: string;
  workspace: string;
  episodio: {
    titulo: string;
    producao: string;
    publicado: boolean;
    data: string | null;
    url: string | null;
    versao: string | null;
    revisao: string | null;
  };
  fluxo: EtapaPiloto[];
  proximoEpisodio: { titulo: string; decisao: string } | null;
  ofertaCta: string | null;
}
export interface CanaisBrain {
  piloto: Canal;
  catalogo: { id: string; nome: string; estado: string | null; projetoId: string | null }[];
}
export interface Oferta {
  id: string;
  nome: string;
  estado: string | null;
  proximoPasso: string | null;
  versaoCadastro: string | null;
  projetoId: string | null;
  versaoDocumentada: string | null;
  gates: { rotulo: string; estado: string }[];
}
export interface LowTicket {
  ofertas: Oferta[];
  historico: string[];
}
export interface LeituraBrain<T> {
  dados: T | null;
  erro: boolean;
}
export interface Brain {
  canais: LeituraBrain<CanaisBrain>;
  lowticket: LeituraBrain<LowTicket>;
}
export interface EstadoPainel {
  evento_id: number;
  brain?: Brain | null;
  label_pessoal?: string;
  tarefas: Tarefa[];
  areas: Area[];
  projetos: Projeto[];
  agents: Agent[];
  decisoes: ItemDecisao[];
  foco_ativo: SessaoFoco | null;
  foco_hoje_s: number;
  saude: Saude;
}

export function tarefaPessoal(tarefa: Pick<Tarefa, 'labels'>, label = 'pessoal'): boolean {
  return tarefa.labels.includes(label);
}
export const tiposEvento = [
  'tarefa.mudou', 'agent.estado', 'agent.pergunta', 'decisao.mudou',
  'foco.iniciado', 'foco.pausado', 'foco.retomado', 'foco.concluido',
  'foco.descartado', 'brain.mudou', 'fonte.saude', 'reset',
] as const;
export interface Evento {
  id: number;
  em: string;
  fonte: Fonte;
  tipo: typeof tiposEvento[number];
  entidade: string;
  entidade_id: string;
  dados: Record<string, unknown>;
}
export const rotas = {
  saude: '/api/saude',
  estado: '/api/estado',
  eventos: '/api/eventos',
  atividade: '/api/atividade',
  tarefaPessoal: '/api/tarefas/pessoal',
  foco: '/api/foco',
  iniciarFoco: '/api/foco/iniciar',
  pausarFoco: '/api/foco/pausar',
  retomarFoco: '/api/foco/retomar',
  concluirFoco: '/api/foco/concluir',
  descartarFoco: '/api/foco/descartar',
} as const;

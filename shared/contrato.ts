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
export interface EstadoPainel {
  evento_id: number;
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

export type PapelArtefato = 'roteiro' | 'locucao' | 'storyboard' | 'contact_sheet' | 'cover_candidate' | 'preview' | 'master' | 'youtube' | 'qa';
export type EstadoRevisao = 'aguardando_revisao' | 'substituida' | 'aprovada' | 'reprovada';
export interface ArtefatoRevisao {
  id: string;
  papel: PapelArtefato;
  versao: string;
  caminho: string;
  mime: string;
  sha256: string;
  tamanho: number;
  modificado_ms: number;
  url: string | null;
  estado: 'disponivel' | 'ausente';
  criado_em: string;
  diagnostico?: string;
}
export interface RevisaoVideo {
  id: string;
  canal_id: string;
  video_id: string;
  titulo: string;
  etapa: string;
  versao: string;
  estado: EstadoRevisao;
  decisao_humana: boolean;
  direitos_status: string | null;
  qa_status: string | null;
  publicacao_status: string | null;
  criada_em: string;
  manifesto: string;
  artefatos: ArtefatoRevisao[];
  url: string | null;
  linha?: string;
  etapa_studio?: string;
  gate?: string;
  substitui?: string;
  vigente?: boolean;
  diagnostico?: string;
  artefato_principal?: string;
  manifesto_sha256?: string;
  decisao_disponivel?: boolean;
}

export interface ComentarioRevisao {
  id: string;
  kind: 'geral' | 'secao' | 'trecho';
  anchor?: { heading: string } | { quote: string };
  text: string;
}

export type EscolhaRevisao = 'aprovado' | 'alteracoes_solicitadas' | 'reprovado';

export interface EntregaDecisao {
  id: string;
  decision: EscolhaRevisao;
  test: boolean;
  estado: 'gravando' | 'registrada' | 'enviada' | 'falha_envio';
  registrada_em: string | null;
  enviada_em: string | null;
  falha_em: string | null;
  tentativa: number;
  ack: {
    history: { status: 'recebido' | 'processado' | 'rejeitado' | 'falhou'; at: string; attempt: number }[];
    reason?: string;
    actions: { kind: string; target?: string; ref?: string; status: string; at: string }[];
  } | null;
}

export interface ContextoEpisodioRevisao {
  linhas: { id: string; status: string; gates: { id: string; status: string }[] }[];
  historico: { versao: string; arquivos: number; direitos: string }[];
}

export function tarefaPessoal(tarefa: Pick<Tarefa, 'labels'>, label = 'pessoal'): boolean {
  return tarefa.labels.includes(label);
}
export const tiposEvento = [
  'tarefa.mudou', 'agent.estado', 'agent.pergunta', 'decisao.mudou',
  'foco.iniciado', 'foco.pausado', 'foco.retomado', 'foco.concluido',
  'foco.descartado', 'fonte.saude', 'revisao.mudou', 'reset',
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

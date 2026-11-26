import type { Agent, Area, EstadoPainel, ItemDecisao, Projeto, Tarefa } from '../dados/contrato';

/** Dados de exemplo no formato do contrato (PRD §4), com datas relativas a `agora`. */
export function criarEstadoMock(agora = Date.now()): EstadoPainel {
  const antes = (min: number) => new Date(agora - min * 60_000).toISOString();
  const dias = (d: number) => antes(d * 24 * 60);
  const linear = (id: string) => `https://linear.app/oceandigi/issue/${id}`;

  const areas: Area[] = [
    { id: 'canais', nome: 'Canais YT', projetos_linear: ['YT'] },
    { id: 'lowticket', nome: 'LowTicket', projetos_linear: ['LT'] },
    { id: 'engenharia', nome: 'Engenharia', projetos_linear: ['TARS'] },
    { id: 'pessoal', nome: 'Pessoal', projetos_linear: [] },
  ];
  const projetos: Projeto[] = [
    { id: 'p-beth', nome: 'YT | Beth', area_id: 'canais' },
    { id: 'p-max', nome: 'YT | Max Runs Ads', area_id: 'canais' },
    { id: 'p-colmeia', nome: 'LT | 04 — Remédios da Roça', area_id: 'lowticket' },
    { id: 'p-glp1', nome: 'LT | 06 — Canetas GLP-1', area_id: 'lowticket' },
    { id: 'p-tars', nome: 'TARS | Engenharia e automações', area_id: 'engenharia' },
  ];

  const agents: Agent[] = [
    { id: 'bot-tars', nome: 'TARS', tipo: 'bot', estado: 'idle', desde: antes(42), tarefa_id: null, workspace: 'TARS', url: null },
    { id: 'bot-hal', nome: 'HAL', tipo: 'bot', estado: 'working', desde: antes(8), tarefa_id: 't-11', workspace: 'BETH-AUDITORIA', url: null },
    { id: 'bot-studio', nome: 'STUDIO', tipo: 'bot', estado: 'working', desde: antes(12), tarefa_id: 't-13', workspace: '03 JARDIM', url: null },
    { id: 'w-prd', nome: 'worker prd-v1', tipo: 'worker', estado: 'working', desde: antes(27), tarefa_id: 't-21', workspace: 'dashboard-tars', url: null },
    { id: 'w-glp1', nome: 'worker glp1-copy', tipo: 'worker', estado: 'blocked', desde: antes(95), tarefa_id: 't-16', workspace: '06 GLP-1', url: null },
  ];
  const agent = (id: string) => agents.find((a) => a.id === id) ?? null;

  const t = (
    id: string,
    n: number,
    titulo: string,
    extra: Partial<Tarefa> & Pick<Tarefa, 'area_id' | 'estado' | 'coluna_painel'>,
  ): Tarefa => ({
    id,
    identificador: `OCE-${n}`,
    titulo,
    descricao: '',
    url: linear(`OCE-${n}`),
    projeto_id: null,
    prioridade: 3,
    prazo: null,
    labels: [],
    responsavel: 'Samuel',
    relacoes: { bloqueada_por: [] },
    agent_ativo: null,
    foco_total_s: 0,
    atualizada_em: antes(60),
    ...extra,
  });

  const tarefas: Tarefa[] = [
    t('t-31', 31, 'Roteiro Beth ep. 4', { area_id: 'canais', projeto_id: 'p-beth', estado: 'Todo', coluna_painel: 'a_fazer', prioridade: 1, labels: ['pessoal'], foco_total_s: 3900, atualizada_em: antes(90) }),
    t('t-14', 14, 'Max: lista de hooks para os próximos 3 vídeos', { area_id: 'canais', projeto_id: 'p-max', estado: 'Todo', coluna_painel: 'a_fazer', prioridade: 2, atualizada_em: dias(1) }),
    t('t-17', 17, 'Página de obrigado da Colmeia com upsell', { area_id: 'lowticket', projeto_id: 'p-colmeia', estado: 'Backlog', coluna_painel: 'a_fazer', prioridade: 3, foco_total_s: 1500, atualizada_em: dias(2) }),
    t('t-40', 40, 'Renovar certificado do domínio', { area_id: 'pessoal', estado: 'Todo', coluna_painel: 'a_fazer', prioridade: 3, labels: ['pessoal'], atualizada_em: antes(300) }),
    t('t-21', 21, 'Revisar PRD v1 do painel', { area_id: 'engenharia', projeto_id: 'p-tars', estado: 'In Progress', coluna_painel: 'em_andamento', prioridade: 2, foco_total_s: 2700, agent_ativo: agent('w-prd'), atualizada_em: antes(27) }),
    t('t-13', 13, 'Jardim: render do episódio piloto', { area_id: 'canais', estado: 'In Progress', coluna_painel: 'em_andamento', prioridade: 2, agent_ativo: agent('bot-studio'), responsavel: null, atualizada_em: antes(12) }),
    t('t-22', 22, 'Servidor do painel e SSE', { area_id: 'engenharia', projeto_id: 'p-tars', estado: 'In Progress', coluna_painel: 'em_andamento', prioridade: 2, foco_total_s: 600, atualizada_em: antes(20) }),
    t('t-11', 11, 'Beth: gate HAL + workspace', { area_id: 'canais', projeto_id: 'p-beth', estado: 'Todo', coluna_painel: 'em_espera', prioridade: 1, labels: ['blocked'], relacoes: { bloqueada_por: ['OCE-9'] }, agent_ativo: agent('bot-hal'), atualizada_em: antes(8) }),
    t('t-12', 12, 'Gate da Colmeia: preço da versão 2', { area_id: 'lowticket', projeto_id: 'p-colmeia', estado: 'Todo', coluna_painel: 'em_espera', prioridade: 2, foco_total_s: 1200, atualizada_em: dias(6) }),
    t('t-16', 16, 'GLP-1: copy do criativo 3', { area_id: 'lowticket', projeto_id: 'p-glp1', estado: 'In Progress', coluna_painel: 'em_espera', prioridade: 3, agent_ativo: agent('w-glp1'), responsavel: null, atualizada_em: antes(95) }),
    t('t-20', 20, 'Configurar repositório do painel', { area_id: 'engenharia', projeto_id: 'p-tars', estado: 'Done', coluna_painel: 'feito', prioridade: 3, foco_total_s: 1800, atualizada_em: antes(240) }),
    t('t-19', 19, 'Épico do Dashboard TARS', { area_id: 'engenharia', projeto_id: 'p-tars', estado: 'Done', coluna_painel: 'feito', prioridade: 2, atualizada_em: dias(1) }),
  ];

  const decisoes: ItemDecisao[] = [
    { id: 'd-1', tipo: 'linear', titulo: 'OCE-11 · Beth: aprovar gate HAL + workspace', criado_em: dias(2), url: linear('OCE-11'), tarefa_id: 't-11' },
    { id: 'd-2', tipo: 'pergunta', titulo: 'TARS pergunta: usar a voz v2 no Max Runs Ads?', criado_em: antes(180), url: null, tarefa_id: 't-14' },
    { id: 'd-3', tipo: 'worker_bloqueado', titulo: 'worker glp1-copy bloqueado: falta o briefing do criativo 3', criado_em: antes(95), url: null, tarefa_id: 't-16' },
  ];

  return {
    evento_id: 120,
    tarefas,
    areas,
    projetos,
    agents,
    decisoes,
    foco_ativo: null,
    foco_hoje_s: 2 * 3600 + 10 * 60,
    saude: {
      linear: { estado: 'ok', aviso: null },
      orca: { estado: 'ok', aviso: null },
      brain: { estado: 'ok', aviso: null },
    },
  };
}

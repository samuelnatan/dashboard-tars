import { tarefaPessoal, type EstadoPainel, type Evento, type IniciarFoco, type SessaoFoco, type Tarefa } from '../dados/contrato';
import { ErroApi, type AcaoFoco, type Conexao, type FonteDados, type NovaTarefaPessoal } from '../dados/fonte';
import { POMODORO_S, estaPausada, focoLiquidoS } from '../lib/tempo';
import { criarEstadoMock } from './dados';

const CHAVE_FOCO = 'tars.mock.foco';

export interface OpcoesMock {
  estado?: EstadoPainel;
  /** Simula mudanças de agents a cada N ms (0 desliga). */
  simularACada?: number;
  /** Atraso artificial das respostas, em ms. */
  latencia?: number;
  agora?: () => number;
}

/**
 * Implementa o contrato em memória. A sessão de foco fica no localStorage para
 * sobreviver a recarregar a página, como o servidor faria com o SQLite.
 */
export function criarFonteMock(opcoes: OpcoesMock = {}): FonteDados {
  const agora = opcoes.agora ?? Date.now;
  const estado = opcoes.estado ?? criarEstadoMock(agora());
  const atividade: Evento[] = [];
  const ouvintes = new Set<(e: Evento) => void>();
  const latencia = opcoes.latencia ?? 0;

  try {
    const salvo = localStorage.getItem(CHAVE_FOCO);
    if (salvo && !opcoes.estado) estado.foco_ativo = JSON.parse(salvo) as SessaoFoco;
  } catch {
    /* sem storage */
  }

  const responder = <T>(valor: T): Promise<T> =>
    new Promise((ok) => (latencia ? setTimeout(() => ok(structuredClone(valor)), latencia) : ok(structuredClone(valor))));

  const emitir = (tipo: Evento['tipo'], entidade: string, entidade_id: string, dados: Record<string, unknown> = {}, fonte: Evento['fonte'] = 'painel') => {
    estado.evento_id += 1;
    const evento: Evento = { id: estado.evento_id, em: new Date(agora()).toISOString(), fonte, tipo, entidade, entidade_id, dados };
    atividade.unshift(evento);
    atividade.length = Math.min(atividade.length, 50);
    for (const ouvir of ouvintes) ouvir(evento);
  };

  const salvarFoco = () => {
    try {
      if (estado.foco_ativo) localStorage.setItem(CHAVE_FOCO, JSON.stringify(estado.foco_ativo));
      else localStorage.removeItem(CHAVE_FOCO);
    } catch {
      /* sem storage */
    }
  };

  const sessaoAtual = (id: string) => {
    const s = estado.foco_ativo;
    if (!s || s.id !== id) throw new ErroApi(409, 'Não há sessão de foco ativa com esse id.');
    return s;
  };

  // Atividade inicial plausível.
  const semente: [Evento['tipo'], string, string, Record<string, unknown>, Evento['fonte']][] = [
    ['agent.estado', 'agent', 'bot-studio', { nome: 'STUDIO', estado: 'working', resumo: 'começou o render do piloto do Jardim' }, 'orca'],
    ['tarefa.mudou', 'tarefa', 't-20', { identificador: 'OCE-20', estado: 'Done', resumo: 'OCE-20 foi para Feito' }, 'linear'],
    ['agent.pergunta', 'agent', 'bot-tars', { nome: 'TARS', resumo: 'perguntou sobre a voz v2 no Max' }, 'orca'],
    ['agent.estado', 'agent', 'w-glp1', { nome: 'worker glp1-copy', estado: 'blocked', resumo: 'ficou bloqueado esperando briefing' }, 'orca'],
    ['agent.estado', 'agent', 'bot-hal', { nome: 'HAL', estado: 'working', resumo: 'começou a auditoria BETH-AUDITORIA' }, 'orca'],
  ];
  semente.forEach(([tipo, ent, id, dados, fonte], i) => {
    atividade.push({ id: 100 + i, em: new Date(agora() - (i + 1) * 9 * 60_000).toISOString(), fonte, tipo, entidade: ent, entidade_id: id, dados });
  });
  atividade.sort((a, b) => b.em.localeCompare(a.em));

  return {
    tipo: 'mock',
    carregarEstado: () => responder(estado),
    carregarAtividade: () => responder(atividade),

    assinar(_cursor, aoEvento, aoMudarConexao: (c: Conexao) => void) {
      ouvintes.add(aoEvento);
      queueMicrotask(() => aoMudarConexao('ao_vivo'));
      let timer: ReturnType<typeof setInterval> | undefined;
      if (opcoes.simularACada) {
        const roteiro = ['bot-tars', 'bot-hal', 'bot-tars', 'bot-studio'];
        let passo = 0;
        timer = setInterval(() => {
          const id = roteiro[passo++ % roteiro.length];
          const a = estado.agents.find((x) => x.id === id);
          if (!a) return;
          a.estado = a.estado === 'working' ? 'idle' : 'working';
          a.desde = new Date(agora()).toISOString();
          emitir('agent.estado', 'agent', a.id, { nome: a.nome, estado: a.estado, resumo: a.estado === 'working' ? 'voltou a trabalhar' : 'ficou ocioso' }, 'orca');
        }, opcoes.simularACada);
      }
      return () => {
        ouvintes.delete(aoEvento);
        clearInterval(timer);
      };
    },

    iniciarFoco(pedido: IniciarFoco) {
      const tarefa = estado.tarefas.find((t) => t.id === pedido.tarefa_id || t.identificador === pedido.tarefa_id);
      if (!tarefa) return Promise.reject(new ErroApi(404, 'Tarefa não encontrada.'));
      if (!tarefaPessoal(tarefa, estado.label_pessoal)) {
        return Promise.reject(new ErroApi(403, 'O foco está disponível apenas para tarefas com a label pessoal do Linear.'));
      }
      if (estado.foco_ativo) return Promise.reject(new ErroApi(409, 'Já existe uma sessão de foco ativa.'));
      const sessao: SessaoFoco = {
        id: `foco-${agora()}`,
        tarefa_id: tarefa.id,
        tipo: pedido.tipo ?? 'pomodoro',
        duracao_planejada_s: pedido.duracao_planejada_s ?? POMODORO_S,
        inicio: new Date(agora()).toISOString(),
        fim: null,
        pausas: [],
        foco_liquido_s: 0,
        resultado: null,
        nota: null,
      };
      if (pedido.mover_para_em_andamento && tarefa.estado === 'Todo') {
        tarefa.estado = 'In Progress';
        tarefa.coluna_painel = 'em_andamento';
        tarefa.atualizada_em = sessao.inicio;
        emitir('tarefa.mudou', 'tarefa', tarefa.id, { identificador: tarefa.identificador, estado: tarefa.estado, resumo: `${tarefa.identificador} foi para Em andamento` }, 'linear');
      }
      estado.foco_ativo = sessao;
      salvarFoco();
      emitir('foco.iniciado', 'foco', sessao.id, { ...sessao, nome: tarefa.identificador, resumo: `Foco iniciado em ${tarefa.identificador}` });
      return responder(sessao);
    },

    acaoFoco(acao: AcaoFoco, id: string) {
      let sessao: SessaoFoco;
      try {
        sessao = sessaoAtual(id);
      } catch (e) {
        return Promise.reject(e);
      }
      const agoraIso = new Date(agora()).toISOString();
      const pausada = estaPausada(sessao);
      if (acao === 'pausar') {
        if (pausada) return Promise.reject(new ErroApi(409, 'A sessão já está pausada.'));
        sessao.pausas.push({ inicio: agoraIso, fim: null });
      } else if (acao === 'retomar') {
        if (!pausada) return Promise.reject(new ErroApi(409, 'A sessão não está pausada.'));
        const aberta = sessao.pausas.find((p) => p.fim === null);
        if (aberta) aberta.fim = agoraIso;
      } else {
        const aberta = sessao.pausas.find((p) => p.fim === null);
        if (aberta) aberta.fim = agoraIso;
        sessao.fim = agoraIso;
        sessao.resultado = acao === 'concluir' ? 'concluida' : 'descartada';
      }
      sessao.foco_liquido_s = focoLiquidoS(sessao, agora());

      const tipoEvento = { pausar: 'foco.pausado', retomar: 'foco.retomado', concluir: 'foco.concluido', descartar: 'foco.descartado' } as const;
      if (sessao.fim) {
        if (acao === 'concluir') {
          estado.foco_hoje_s += sessao.foco_liquido_s;
          const tarefa = estado.tarefas.find((t) => t.id === sessao.tarefa_id);
          if (tarefa) tarefa.foco_total_s += sessao.foco_liquido_s;
        }
        estado.foco_ativo = null;
      }
      salvarFoco();
      emitir(tipoEvento[acao], 'foco', sessao.id, { ...sessao, nome: sessao.tarefa_id });
      return responder(sessao);
    },

    criarTarefaPessoal(nova: NovaTarefaPessoal) {
      const titulo = nova.titulo.trim();
      if (!titulo) return Promise.reject(new ErroApi(400, 'Dê um título para a tarefa.'));
      const n = 41 + estado.tarefas.filter((t) => tarefaPessoal(t, estado.label_pessoal)).length;
      const tarefa: Tarefa = {
        id: `t-${n}-${agora()}`,
        identificador: `OCE-${n}`,
        titulo,
        descricao: nova.descricao ?? '',
        url: `https://linear.app/oceandigi/issue/OCE-${n}`,
        estado: 'Todo',
        projeto_id: null,
        area_id: 'pessoal',
        prioridade: 3,
        prazo: null,
        labels: [estado.label_pessoal ?? 'pessoal'],
        responsavel: 'Samuel',
        relacoes: { bloqueada_por: [] },
        coluna_painel: 'a_fazer',
        agent_ativo: null,
        foco_total_s: 0,
        atualizada_em: new Date(agora()).toISOString(),
      };
      estado.tarefas.push(tarefa);
      emitir('tarefa.mudou', 'tarefa', tarefa.id, { identificador: tarefa.identificador, resumo: `Tarefa pessoal ${tarefa.identificador} criada` }, 'linear');
      return responder(tarefa);
    },
  };
}

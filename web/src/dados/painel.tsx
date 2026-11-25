import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EstadoPainel, Evento, SessaoFoco, Tarefa } from './contrato';
import type { AcaoFoco, Conexao, FonteDados, NovaTarefaPessoal } from './fonte';

export type StatusCarga = 'carregando' | 'pronto' | 'erro';

export interface Aviso {
  id: number;
  tipo: 'erro' | 'info';
  texto: string;
}

export interface Painel {
  fonte: FonteDados['tipo'];
  status: StatusCarga;
  erroCarga: string | null;
  estado: EstadoPainel | null;
  atividade: Evento[];
  conexao: Conexao;
  ocupado: boolean;
  aviso: Aviso | null;
  recarregar: () => void;
  iniciarFoco: (tarefaId: string, moverParaEmAndamento: boolean) => Promise<SessaoFoco | null>;
  acaoFoco: (acao: AcaoFoco) => Promise<SessaoFoco | null>;
  criarTarefaPessoal: (nova: NovaTarefaPessoal) => Promise<Tarefa | null>;
  dispensarAviso: () => void;
}

const ContextoPainel = createContext<Painel | null>(null);

const mensagem = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.');

/** Carrega o snapshot, assina o SSE e expõe as ações para a interface. */
export function ProvedorPainel({ fonte, children }: { fonte: FonteDados; children: ReactNode }) {
  const [status, setStatus] = useState<StatusCarga>('carregando');
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoPainel | null>(null);
  const [atividade, setAtividade] = useState<Evento[]>([]);
  const [conexao, setConexao] = useState<Conexao>('conectando');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const sincronizar = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const avisar = useCallback((tipo: Aviso['tipo'], texto: string) => setAviso({ id: Date.now(), tipo, texto }), []);

  const atualizar = useCallback(
    () =>
      Promise.all([fonte.carregarEstado(), fonte.carregarAtividade().catch(() => null)]).then(([novo, eventos]) => {
        setEstado(novo);
        if (eventos) setAtividade(eventos);
        return novo;
      }),
    [fonte],
  );

  // Carga inicial + assinatura do stream.
  useEffect(() => {
    let ativo = true;
    let fechar: (() => void) | undefined;
    atualizar()
      .then((inicial) => {
        if (!ativo) return;
        setStatus('pronto');
        setErroCarga(null);
        fechar = fonte.assinar(
          inicial.evento_id,
          (evento) => {
            // O contrato manda buscar o snapshot de novo a cada evento (docs/api.md).
            // Agrupamos rajadas para fazer uma leitura só.
            clearTimeout(sincronizar.current);
            sincronizar.current = setTimeout(() => void atualizar().catch(() => undefined), evento.tipo === 'reset' ? 0 : 200);
          },
          setConexao,
        );
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        setStatus('erro');
        setErroCarga(mensagem(e));
        setConexao('fora_do_ar');
      });
    return () => {
      ativo = false;
      fechar?.();
      clearTimeout(sincronizar.current);
    };
  }, [fonte, atualizar, tentativa]);

  const executar = useCallback(
    async <T,>(acao: () => Promise<T>, aplicar?: (r: T) => void): Promise<T | null> => {
      setOcupado(true);
      try {
        const r = await acao();
        aplicar?.(r);
        return r;
      } catch (e) {
        avisar('erro', mensagem(e));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [avisar],
  );

  const iniciarFoco = useCallback(
    (tarefaId: string, mover: boolean) =>
      executar(
        () => fonte.iniciarFoco({ tarefa_id: tarefaId, tipo: 'pomodoro', mover_para_em_andamento: mover }),
        (sessao) => setEstado((e) => (e ? { ...e, foco_ativo: sessao } : e)),
      ),
    [executar, fonte],
  );

  const focoId = estado?.foco_ativo?.id;
  const acaoFoco = useCallback(
    (acao: AcaoFoco) => {
      if (!focoId) return Promise.resolve(null);
      return executar(
        () => fonte.acaoFoco(acao, focoId),
        (sessao) =>
          setEstado((e) => {
            if (!e) return e;
            if (!sessao.fim) return { ...e, foco_ativo: sessao };
            // Sessão encerrada: some da barra; o snapshot seguinte traz os totais.
            const ganho = sessao.resultado === 'concluida' ? sessao.foco_liquido_s : 0;
            return {
              ...e,
              foco_ativo: null,
              foco_hoje_s: e.foco_hoje_s + ganho,
              tarefas: e.tarefas.map((t) => (t.id === sessao.tarefa_id ? { ...t, foco_total_s: t.foco_total_s + ganho } : t)),
            };
          }),
      );
    },
    [executar, fonte, focoId],
  );

  const criarTarefaPessoal = useCallback(
    (nova: NovaTarefaPessoal) =>
      executar(
        () => fonte.criarTarefaPessoal(nova),
        (tarefa) => {
          setEstado((e) => (e && !e.tarefas.some((t) => t.id === tarefa.id) ? { ...e, tarefas: [...e.tarefas, tarefa] } : e));
          avisar('info', `${tarefa.identificador} criada no Linear com a label pessoal.`);
        },
      ),
    [executar, fonte, avisar],
  );

  const valor = useMemo<Painel>(
    () => ({
      fonte: fonte.tipo,
      status,
      erroCarga,
      estado,
      atividade,
      conexao,
      ocupado,
      aviso,
      recarregar: () => {
        setStatus('carregando');
        setTentativa((n) => n + 1);
      },
      iniciarFoco,
      acaoFoco,
      criarTarefaPessoal,
      dispensarAviso: () => setAviso(null),
    }),
    [fonte.tipo, status, erroCarga, estado, atividade, conexao, ocupado, aviso, iniciarFoco, acaoFoco, criarTarefaPessoal],
  );

  return <ContextoPainel.Provider value={valor}>{children}</ContextoPainel.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook do mesmo contexto
export function usePainel(): Painel {
  const painel = useContext(ContextoPainel);
  if (!painel) throw new Error('usePainel precisa de <ProvedorPainel>.');
  return painel;
}

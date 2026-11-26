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
  /** Há mudança avisada pelo stream que ainda não conseguimos ler. */
  desatualizado: boolean;
  ocupado: boolean;
  aviso: Aviso | null;
  /** Última sessão encerrada (POST ou evento `foco.concluido`), para iniciar a pausa. */
  ultimoEncerramento: SessaoFoco | null;
  recarregar: () => void;
  iniciarFoco: (tarefaId: string, moverParaEmAndamento: boolean) => Promise<SessaoFoco | null>;
  acaoFoco: (acao: AcaoFoco) => Promise<SessaoFoco | null>;
  criarTarefaPessoal: (nova: NovaTarefaPessoal) => Promise<Tarefa | null>;
  dispensarAviso: () => void;
}

const ContextoPainel = createContext<Painel | null>(null);

const mensagem = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.');

/** Atraso para juntar uma rajada de eventos numa leitura só, e o teto dessa espera. */
const JUNTAR_MS = 200;
const ESPERA_MAXIMA_MS = 1000;

/** `dados` de um evento de foco do servidor trazem a sessão inteira. */
function sessaoDoEvento(e: Evento): SessaoFoco | null {
  const d = e.dados as Partial<SessaoFoco>;
  return typeof d.id === 'string' && typeof d.fim === 'string' && typeof d.duracao_planejada_s === 'number' && typeof d.foco_liquido_s === 'number'
    ? (d as SessaoFoco)
    : null;
}

function msAteAmanha(): number {
  const amanha = new Date();
  amanha.setHours(24, 0, 1, 0);
  return amanha.getTime() - Date.now();
}

/**
 * Carrega o snapshot, assina o SSE e expõe as ações para a interface.
 *
 * Consistência: cada leitura recebe um número de ordem. Uma leitura só é
 * aplicada se for mais nova que a última aplicada e que a última escrita local
 * (uma leitura que saiu antes de um POST pode não ver o efeito dele). Um evento
 * do stream deixa a leitura pendente até um snapshot ser aplicado, com nova
 * tentativa e aviso de dados desatualizados.
 */
export function ProvedorPainel({ fonte, children }: { fonte: FonteDados; children: ReactNode }) {
  const [status, setStatus] = useState<StatusCarga>('carregando');
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoPainel | null>(null);
  const [atividade, setAtividade] = useState<Evento[]>([]);
  const [conexao, setConexao] = useState<Conexao>('conectando');
  const [desatualizado, setDesatualizado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ultimoEncerramento, setUltimoEncerramento] = useState<SessaoFoco | null>(null);
  const [tentativa, setTentativa] = useState(0);

  const ordem = useRef({ proxima: 0, aplicada: 0, escrita: 0, cursor: -1, reset: 0, aceitarCursorMenor: false });
  const sync = useRef({ pendente: false, emVoo: false, desde: 0, falhas: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const stream = useRef<{ fechar?: () => void; abrir?: (cursor: number) => void }>({});
  const escritaEmCurso = useRef(false);

  const avisar = useCallback((tipo: Aviso['tipo'], texto: string) => setAviso({ id: Date.now(), tipo, texto }), []);

  /** Lê snapshot + atividade e aplica só se ainda for a leitura mais nova. */
  const ler = useCallback(async (): Promise<EstadoPainel | null> => {
    const o = ordem.current;
    const n = ++o.proxima;
    const reset = o.reset;
    const [novo, eventos] = await Promise.all([fonte.carregarEstado(), fonte.carregarAtividade().catch(() => null)]);
    if (reset !== o.reset || n <= o.aplicada || n <= o.escrita) return null;
    if (novo.evento_id < o.cursor && !o.aceitarCursorMenor) return null;
    const reancorar = o.aceitarCursorMenor;
    o.aplicada = n;
    o.cursor = novo.evento_id;
    o.aceitarCursorMenor = false;
    setEstado(novo);
    if (eventos) setAtividade(eventos);
    if (reancorar) {
      stream.current.fechar?.();
      stream.current.abrir?.(novo.evento_id);
    }
    return novo;
  }, [fonte]);

  const agendar = useCallback(
    function programar(atraso: number) {
      const s = sync.current;
      clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        if (s.emVoo) return;
        s.pendente = false;
        s.emVoo = true;
        ler()
          .then((novo) => {
            if (!novo) {
              s.pendente = true;
              return;
            }
            s.falhas = 0;
            setDesatualizado(false);
          })
          .catch(() => {
            s.pendente = true;
            s.falhas += 1;
            setDesatualizado(true);
          })
          .finally(() => {
            s.emVoo = false;
            if (s.pendente) programar(s.falhas ? Math.min(30_000, 1000 * 2 ** s.falhas) : 0);
            else s.desde = 0;
          });
      }, atraso);
    },
    [ler],
  );

  /** Pede uma leitura: junta rajadas, mas nunca espera mais que ESPERA_MAXIMA_MS. */
  const pedirLeitura = useCallback(
    (imediata = false) => {
      const s = sync.current;
      s.pendente = true;
      if (!s.desde) s.desde = Date.now();
      if (s.emVoo) return; // o finally reagenda
      if (s.falhas && !imediata) return; // já há nova tentativa agendada com espera
      const restante = Math.max(0, s.desde + ESPERA_MAXIMA_MS - Date.now());
      agendar(imediata ? 0 : Math.min(JUNTAR_MS, restante));
    },
    [agendar],
  );

  // Carga inicial + assinatura do stream.
  useEffect(() => {
    let ativo = true;
    const o = ordem.current;
    o.cursor = -1;
    const aoEvento = (evento: Evento) => {
      if (evento.tipo === 'reset') {
        // O servidor manda o cursor autoritativo; o snapshot seguinte reancora o stream.
        o.reset += 1;
        o.aceitarCursorMenor = true;
        pedirLeitura(true);
        return;
      }
      if (evento.tipo === 'foco.concluido') {
        const sessao = sessaoDoEvento(evento);
        if (sessao) setUltimoEncerramento((atual) => (atual?.id === sessao.id ? atual : sessao));
      }
      pedirLeitura();
    };
    const abrir = (cursor: number) => {
      stream.current.fechar = fonte.assinar(cursor, aoEvento, setConexao);
    };
    stream.current.abrir = abrir;

    const n = ++o.proxima;
    Promise.all([fonte.carregarEstado(), fonte.carregarAtividade().catch(() => null)])
      .then(([inicial, eventos]) => {
        if (!ativo) return;
        o.aplicada = n;
        o.cursor = inicial.evento_id;
        setEstado(inicial);
        if (eventos) setAtividade(eventos);
        setStatus('pronto');
        setErroCarga(null);
        abrir(inicial.evento_id);
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        setStatus('erro');
        setErroCarga(mensagem(e));
        setConexao('fora_do_ar');
      });
    const s = sync.current;
    return () => {
      ativo = false;
      stream.current.fechar?.();
      stream.current = {};
      clearTimeout(s.timer);
    };
  }, [fonte, tentativa, pedirLeitura]);

  // Na virada do dia, o "foco hoje" do servidor zera: relê o snapshot.
  useEffect(() => {
    if (status !== 'pronto') return;
    let timer: ReturnType<typeof setTimeout>;
    const armar = () => {
      timer = setTimeout(() => {
        pedirLeitura(true);
        armar();
      }, msAteAmanha());
    };
    armar();
    return () => clearTimeout(timer);
  }, [status, pedirLeitura]);

  /** Executa uma escrita: invalida leituras em voo, aplica a resposta e relê. */
  const executar = useCallback(
    async <T,>(acao: () => Promise<T>, aplicar?: (r: T) => void): Promise<T | null> => {
      if (escritaEmCurso.current) return null;
      escritaEmCurso.current = true;
      setOcupado(true);
      try {
        const r = await acao();
        const o = ordem.current;
        o.escrita = o.proxima;
        aplicar?.(r);
        try {
          if (!(await ler())) pedirLeitura(true);
        } catch {
          setDesatualizado(true);
          pedirLeitura(true);
        }
        return r;
      } catch (e) {
        avisar('erro', mensagem(e));
        pedirLeitura(true);
        return null;
      } finally {
        escritaEmCurso.current = false;
        setOcupado(false);
      }
    },
    [avisar, ler, pedirLeitura],
  );

  const iniciarFoco = useCallback(
    (tarefaId: string, mover: boolean) =>
      executar(
        () => fonte.iniciarFoco({ tarefa_id: tarefaId, tipo: 'pomodoro', mover_para_em_andamento: mover }),
      ),
    [executar, fonte],
  );

  const focoId = estado?.foco_ativo?.id;
  const acaoFoco = useCallback(
    (acao: AcaoFoco) => {
      if (!focoId) return Promise.resolve(null);
      return executar(
        () => fonte.acaoFoco(acao, focoId),
        (sessao) => {
          if (sessao.resultado === 'concluida') setUltimoEncerramento(sessao);
        },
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
      desatualizado,
      ocupado,
      aviso,
      ultimoEncerramento,
      recarregar: () => {
        setStatus('carregando');
        setTentativa((n) => n + 1);
      },
      iniciarFoco,
      acaoFoco,
      criarTarefaPessoal,
      dispensarAviso: () => setAviso(null),
    }),
    [fonte.tipo, status, erroCarga, estado, atividade, conexao, desatualizado, ocupado, aviso, ultimoEncerramento, iniciarFoco, acaoFoco, criarTarefaPessoal],
  );

  return <ContextoPainel.Provider value={valor}>{children}</ContextoPainel.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook do mesmo contexto
export function usePainel(): Painel {
  const painel = useContext(ContextoPainel);
  if (!painel) throw new Error('usePainel precisa de <ProvedorPainel>.');
  return painel;
}

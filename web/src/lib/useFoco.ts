import { createContext, createElement, useContext, useEffect, type ReactNode } from 'react';
import type { SessaoFoco, Tarefa } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { useIntervalo } from './intervalo';
import { notificarUmaVez } from './notificar';
import { estaPausada, focoLiquidoS, formatarCronometro, inicioDoDia } from './tempo';
import { useAgora } from './useAgora';

export interface FocoAoVivo {
  sessao: SessaoFoco | null;
  tarefa: Tarefa | null;
  pausada: boolean;
  liquidoS: number;
  restanteS: number;
  /** 0..1 do pomodoro cumprido (passa de 1 no tempo extra). */
  progresso: number;
  /** Foco do dia, somando a sessão aberta. */
  focoHojeS: number;
  /** Tempo ainda fora dos totais do snapshot (sessão aberta). */
  focoTotalExtraS: number;
  /** Foco acumulado da tarefa, somando a sessão aberta quando é dela. */
  focoDaTarefa: (t: Tarefa) => number;
  intervaloRestanteS: number | null;
  intervaloTarefa: Tarefa | null;
}

/**
 * Deriva o cronômetro dos carimbos da sessão. Também cuida das notificações e
 * do título da aba (útil com a aba em segundo plano).
 */
function useFocoInterno(): FocoAoVivo {
  const { estado, ultimoEncerramento } = usePainel();
  const { intervalo, encerrarIntervalo, iniciarIntervaloDaSessao } = useIntervalo();
  const sessao = estado?.foco_ativo ?? null;
  const pausada = sessao ? estaPausada(sessao) : false;
  const agora = useAgora(1000, Boolean(sessao || intervalo));

  const tarefa = sessao ? (estado?.tarefas.find((t) => t.id === sessao.tarefa_id) ?? null) : null;
  const liquidoS = sessao ? focoLiquidoS(sessao, agora) : 0;
  const restante = sessao ? sessao.duracao_planejada_s - liquidoS : 0;
  // Os totais do snapshot incluem as sessões encerradas.
  const extraHoje = sessao ? focoLiquidoS(sessao, agora, inicioDoDia(agora)) : 0;
  const extraDaTarefa = (t: Tarefa) => (sessao?.tarefa_id === t.id ? liquidoS : 0);
  const intervaloRestanteS = intervalo ? Math.ceil((intervalo.fim - agora) / 1000) : null;
  const intervaloTarefa = intervalo ? (estado?.tarefas.find((t) => t.id === intervalo.tarefaId) ?? null) : null;

  // Pomodoro cumprido, encerrado aqui ou pelo servidor (que conclui sozinho ao
  // atingir a duração): abre a pausa e notifica uma vez por sessão.
  useEffect(() => {
    const s = ultimoEncerramento;
    if (!s || !s.fim || s.resultado !== 'concluida' || s.tipo !== 'pomodoro') return;
    if (s.foco_liquido_s < s.duracao_planejada_s) return;
    notificarUmaVez(`foco-${s.id}`, 'Pomodoro cumprido', 'Hora da pausa de 5 min.');
    iniciarIntervaloDaSessao(s.id, s.tarefa_id, s.fim);
  }, [ultimoEncerramento, iniciarIntervaloDaSessao]);

  const tempoCumprido = Boolean(sessao && restante <= 0);
  useEffect(() => {
    if (sessao && tempoCumprido) {
      notificarUmaVez(`foco-${sessao.id}`, 'Pomodoro cumprido', `${tarefa?.identificador ?? 'Tarefa'}: hora de concluir e fazer uma pausa de 5 min.`);
    }
  }, [sessao, tempoCumprido, tarefa?.identificador]);

  const intervaloAcabou = intervaloRestanteS !== null && intervaloRestanteS <= 0;
  useEffect(() => {
    if (intervalo && intervaloAcabou) {
      notificarUmaVez(`intervalo-${intervalo.fim}`, 'Pausa encerrada', 'Pronto para o próximo pomodoro?');
    }
  }, [intervalo, intervaloAcabou]);

  // Intervalo esquecido há mais de 1 h: descarta.
  useEffect(() => {
    if (intervaloRestanteS !== null && intervaloRestanteS < -3600) encerrarIntervalo();
  }, [intervaloRestanteS, encerrarIntervalo]);

  useEffect(() => {
    const base = 'TARS · Painel';
    if (sessao) document.title = `${pausada ? '⏸' : '●'} ${formatarCronometro(restante)} · ${tarefa?.identificador ?? 'Foco'}`;
    else if (intervaloRestanteS !== null && intervaloRestanteS > 0) document.title = `Pausa ${formatarCronometro(intervaloRestanteS)} · TARS`;
    else document.title = base;
    return () => {
      document.title = base;
    };
  }, [sessao, pausada, restante, tarefa?.identificador, intervaloRestanteS]);

  return {
    sessao,
    tarefa,
    pausada,
    liquidoS,
    restanteS: restante,
    progresso: sessao ? liquidoS / sessao.duracao_planejada_s : 0,
    focoHojeS: (estado?.foco_hoje_s ?? 0) + extraHoje,
    focoTotalExtraS: liquidoS,
    focoDaTarefa: (t) => t.foco_total_s + extraDaTarefa(t),
    intervaloRestanteS,
    intervaloTarefa,
  };
}

const ContextoFoco = createContext<FocoAoVivo | null>(null);

/** Um relógio só para a página inteira (um Worker, um efeito de título). */
export function ProvedorFoco({ children }: { children: ReactNode }) {
  return createElement(ContextoFoco.Provider, { value: useFocoInterno() }, children);
}

export function useFoco(): FocoAoVivo {
  const foco = useContext(ContextoFoco);
  if (!foco) throw new Error('useFoco precisa de <ProvedorFoco>.');
  return foco;
}

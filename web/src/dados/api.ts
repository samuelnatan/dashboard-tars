import { rotas, tiposEvento, type EstadoPainel, type Evento, type IniciarFoco, type SessaoFoco, type Tarefa } from './contrato';
import { ErroApi, type AcaoFoco, type FonteDados, type NovaTarefaPessoal } from './fonte';

const rotaAcao: Record<AcaoFoco, string> = {
  pausar: rotas.pausarFoco,
  retomar: rotas.retomarFoco,
  concluir: rotas.concluirFoco,
  descartar: rotas.descartarFoco,
};

async function lerJson<T>(resposta: Response): Promise<T> {
  if (!resposta.ok) {
    let mensagem = `Erro ${resposta.status}`;
    try {
      const corpo = (await resposta.json()) as { erro?: string };
      if (corpo.erro) mensagem = corpo.erro;
    } catch {
      /* corpo sem JSON */
    }
    throw new ErroApi(resposta.status, mensagem);
  }
  return (await resposta.json()) as T;
}

/** Fonte real: REST em /api e SSE em /api/eventos (docs/api.md). */
export function criarFonteApi(base = ''): FonteDados {
  const obter = <T>(rota: string) => fetch(base + rota, { headers: { Accept: 'application/json' } }).then(lerJson<T>);
  const enviar = <T>(rota: string, corpo: unknown) =>
    fetch(base + rota, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Painel': '1', Accept: 'application/json' },
      body: JSON.stringify(corpo),
    }).then(lerJson<T>);

  return {
    tipo: 'api',
    carregarEstado: () => obter<EstadoPainel>(rotas.estado),
    carregarAtividade: () => obter<Evento[]>(rotas.atividade),
    iniciarFoco: (pedido: IniciarFoco) => enviar<SessaoFoco>(rotas.iniciarFoco, pedido),
    acaoFoco: (acao: AcaoFoco, id: string) => enviar<SessaoFoco>(rotaAcao[acao], { id }),
    criarTarefaPessoal: (nova: NovaTarefaPessoal) => enviar<Tarefa>(rotas.tarefaPessoal, nova),

    assinar(cursor, aoEvento, aoMudarConexao) {
      let ultimoId = cursor;
      let fonte: EventSource | null = null;
      let espera: ReturnType<typeof setTimeout> | undefined;
      let tentativas = 0;
      let fechado = false;

      const abrir = () => {
        aoMudarConexao(tentativas === 0 ? 'conectando' : 'reconectando');
        fonte = new EventSource(`${base}${rotas.eventos}?desde=${ultimoId}`);
        fonte.onopen = () => {
          tentativas = 0;
          aoMudarConexao('ao_vivo');
        };
        const receber = (msg: MessageEvent<string>) => {
          try {
            const evento = JSON.parse(msg.data) as Evento;
            // `reset` traz o cursor autoritativo do servidor, que pode ser menor
            // que o nosso (base recriada). Nos demais, o cursor só avança.
            ultimoId = evento.tipo === 'reset' ? evento.id : Math.max(ultimoId, evento.id);
            aoEvento(evento);
          } catch {
            /* mensagem fora do contrato: ignora */
          }
        };
        for (const tipo of tiposEvento) fonte.addEventListener(tipo, receber as EventListener);
        fonte.onmessage = receber;
        fonte.onerror = () => {
          // O EventSource reconecta sozinho, mas sem o cursor novo na URL.
          // Fechamos e reabrimos com `?desde=` e espera crescente (1 s → 30 s).
          fonte?.close();
          if (fechado) return;
          tentativas += 1;
          aoMudarConexao(tentativas >= 3 ? 'fora_do_ar' : 'reconectando');
          espera = setTimeout(abrir, Math.min(30_000, 1000 * 2 ** (tentativas - 1)));
        };
      };

      abrir();
      return () => {
        fechado = true;
        clearTimeout(espera);
        fonte?.close();
      };
    },
  };
}

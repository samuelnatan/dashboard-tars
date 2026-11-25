import type { SessaoFoco } from '../dados/contrato';

/** Duração padrão do pomodoro (PRD P-14: 25/5). */
export const POMODORO_S = 25 * 60;
export const PAUSA_CURTA_S = 5 * 60;

const ms = (iso: string) => new Date(iso).getTime();

/**
 * Foco líquido em segundos no instante `agora`: fim (ou agora) − início − pausas.
 * Calculado sempre a partir dos carimbos, nunca somando ticks, para o cronômetro
 * continuar certo com a aba em segundo plano ou depois de recarregar.
 * Com `desde`, conta só o trecho a partir desse instante (ex.: meia-noite),
 * como o servidor faz para o "foco hoje".
 */
export function focoLiquidoS(sessao: SessaoFoco, agora: number, desde = 0): number {
  const fim = Math.min(agora, sessao.fim ? ms(sessao.fim) : agora);
  const inicio = Math.max(desde, ms(sessao.inicio));
  if (fim <= inicio) return 0;
  let pausado = 0;
  for (const p of sessao.pausas) {
    const fimPausa = p.fim ? ms(p.fim) : fim;
    pausado += Math.max(0, Math.min(fimPausa, fim) - Math.max(inicio, ms(p.inicio)));
  }
  return Math.max(0, Math.floor((fim - inicio - pausado) / 1000));
}

/** Meia-noite local do dia de `agora`. */
export function inicioDoDia(agora: number): number {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function estaPausada(sessao: SessaoFoco): boolean {
  return sessao.pausas.some((p) => p.fim === null);
}

/** Segundos restantes do pomodoro; negativo quando passou do tempo. */
export function restanteS(sessao: SessaoFoco, agora: number): number {
  return sessao.duracao_planejada_s - focoLiquidoS(sessao, agora);
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** `mm:ss` (ou `h:mm:ss`) para o cronômetro. Valores negativos ganham `+`. */
export function formatarCronometro(segundos: number): string {
  const sinal = segundos < 0 ? '+' : '';
  const s = Math.abs(Math.trunc(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${sinal}${h}:${doisDigitos(m)}:${doisDigitos(r)}` : `${sinal}${doisDigitos(m)}:${doisDigitos(r)}`;
}

/** Duração legível: `0 min`, `25 min`, `2h10`, `3h`. */
export function formatarDuracao(segundos: number): string {
  const totalMin = Math.floor(Math.max(0, segundos) / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${doisDigitos(m)}`;
}

/** Idade relativa curta: `agora`, `12 min`, `3 h`, `2 d`. */
export function formatarIdade(iso: string | null, agora: number): string {
  if (!iso) return '';
  const seg = Math.max(0, (agora - ms(iso)) / 1000);
  if (seg < 60) return 'agora';
  if (seg < 3600) return `${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `${Math.floor(seg / 3600)} h`;
  return `${Math.floor(seg / 86400)} d`;
}

const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function formatarDia(data: Date): string {
  const t = fmtDia.format(data);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function formatarHora(iso: string): string {
  return fmtHora.format(new Date(iso));
}

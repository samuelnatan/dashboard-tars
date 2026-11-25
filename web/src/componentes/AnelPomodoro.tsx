import type { ReactNode } from 'react';

/**
 * Medidor do pomodoro: uma razão contra um limite (dataviz: meter). O trilho é
 * um degrau escuro da mesma rampa do acento; o arco cresce no sentido horário.
 */
export function AnelPomodoro({ progresso, tamanho, espessura = 8, pausada, children }: { progresso: number; tamanho: number; espessura?: number; pausada: boolean; children: ReactNode }) {
  const r = (tamanho - espessura) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progresso));
  return (
    <div className="anel" style={{ width: tamanho, height: tamanho }} data-pausada={pausada || undefined} data-cumprido={progresso >= 1 || undefined}>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} aria-hidden="true">
        <circle className="anel-trilho" cx={tamanho / 2} cy={tamanho / 2} r={r} strokeWidth={espessura} fill="none" />
        <circle
          className="anel-arco"
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          strokeWidth={espessura}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - p)}
          transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`}
        />
      </svg>
      <div className="anel-centro">{children}</div>
    </div>
  );
}

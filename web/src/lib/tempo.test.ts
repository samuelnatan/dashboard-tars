import { describe, expect, it } from 'vitest';
import type { SessaoFoco } from '../dados/contrato';
import { estaPausada, focoLiquidoS, formatarCronometro, formatarDuracao, restanteS } from './tempo';

const t0 = Date.parse('2026-11-25T10:00:00Z');
const iso = (seg: number) => new Date(t0 + seg * 1000).toISOString();
const sessao = (extra: Partial<SessaoFoco> = {}): SessaoFoco => ({
  id: 's',
  tarefa_id: 't',
  tipo: 'pomodoro',
  duracao_planejada_s: 1500,
  inicio: iso(0),
  fim: null,
  pausas: [],
  foco_liquido_s: 0,
  resultado: null,
  nota: null,
  ...extra,
});

describe('focoLiquidoS', () => {
  it('conta o tempo desde o início pelo relógio, não por ticks', () => {
    expect(focoLiquidoS(sessao(), t0 + 600_000)).toBe(600);
  });

  it('desconta pausas fechadas e a pausa aberta', () => {
    const s = sessao({ pausas: [{ inicio: iso(60), fim: iso(120) }, { inicio: iso(300), fim: null }] });
    // 300 s decorridos até a pausa aberta, menos 60 s da primeira pausa.
    expect(focoLiquidoS(s, t0 + 900_000)).toBe(240);
    expect(estaPausada(s)).toBe(true);
  });

  it('usa o fim da sessão quando ela já terminou', () => {
    expect(focoLiquidoS(sessao({ fim: iso(1500) }), t0 + 9_999_000)).toBe(1500);
  });

  it('fica negativo no restante quando passa do tempo planejado', () => {
    expect(restanteS(sessao(), t0 + 1_560_000)).toBe(-60);
  });
});

describe('formatação', () => {
  it('formata o cronômetro', () => {
    expect(formatarCronometro(1500)).toBe('25:00');
    expect(formatarCronometro(59)).toBe('00:59');
    expect(formatarCronometro(-72)).toBe('+01:12');
    expect(formatarCronometro(3725)).toBe('1:02:05');
  });

  it('formata durações', () => {
    expect(formatarDuracao(0)).toBe('0 min');
    expect(formatarDuracao(1500)).toBe('25 min');
    expect(formatarDuracao(7800)).toBe('2h10');
    expect(formatarDuracao(10800)).toBe('3h');
  });
});

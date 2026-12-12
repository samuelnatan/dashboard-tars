// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Regras puras do gesto (as mesmas de telas/linha_regras.js): a tela só prevê, quem decide é o servidor (motor_morph/linha.py)
export const IMA_PX = 9;
const HISTERESE = 1.6;
const fim = c => c.inicio + c.dur;

// alvos: [{px, tipo}] (a agulha ganha empate); preso: px onde já está grudado. Devolve {px, alvo}.
export function imantar(px, alvos, ligado = true, preso = null, dist = IMA_PX) {
  if (!ligado) return { px, alvo: null };
  if (preso != null && Math.abs(px - preso) <= dist * HISTERESE) return { px: preso, alvo: alvos.find(a => a.px === preso) || { px: preso } };
  let melhor = null;
  for (const a of alvos) {
    const d = Math.abs(px - a.px);
    if (d > dist) continue;
    if (!melhor || d < melhor.d - 0.01 || (Math.abs(d - melhor.d) <= 0.01 && a.tipo === "agulha")) melhor = { d, a };
  }
  return melhor ? { px: melhor.a.px, alvo: melhor.a } : { px, alvo: null };
}

// zoom com o tempo debaixo do ponteiro parado (ppq = pixels por quadro, rol = rolagem, xp = ponteiro)
export function zoom(ppq, rol, xp, fator, min, max) {
  const q = (rol + xp) / ppq, n = Math.max(min, Math.min(max, ppq * fator));
  return { ppq: n, rol: Math.max(0, q * n - xp) };
}

// aparar: para no vizinho, no zero e no fim da fonte; a esquerda mexe na entrada junto
export function aparar(c, lado, quadro, vizinhos, fonte) {
  const v = c.velocidade || 1;
  if (lado === "esq") {
    let lim = Math.max(0, ...vizinhos.filter(o => fim(o) <= c.inicio).map(fim));
    if (fonte != null || c.entrada) lim = Math.max(lim, c.inicio - Math.floor(c.entrada / v));
    const novo = Math.min(Math.max(quadro, lim), fim(c) - 1);
    return { inicio: novo, dur: fim(c) - novo, entrada: Math.max(0, c.entrada + Math.round((novo - c.inicio) * v)) };
  }
  let lim = Math.min(1e9, ...vizinhos.filter(o => o.inicio >= fim(c)).map(o => o.inicio));
  if (fonte != null) lim = Math.min(lim, c.inicio + Math.floor((fonte - c.entrada) / v));
  const novo = Math.max(Math.min(quadro, lim), c.inicio + 1);
  return { inicio: c.inicio, dur: novo - c.inicio, entrada: c.entrada };
}

// mover: mesmo deslocamento para a seleção; caindo em cima de outro, encosta no vizinho (null = não cabe)
export function mover(cs, d, outros, trilha) {
  const conflitos = dd => {
    const out = [];
    for (const c of cs) {
      const a = c.inicio + dd, b = fim(c) + dd, t = trilha || c.trilha;
      if (a < 0) out.push([c, null]);
      for (const o of outros) if (o.trilha === t && o.inicio < b && a < fim(o)) out.push([c, o]);
    }
    return out;
  };
  const cf = conflitos(d);
  if (!cf.length) return d;
  const cand = new Set([-Math.min(...cs.map(c => c.inicio))]);
  for (const [c, o] of cf) if (o) { cand.add(o.inicio - fim(c)); cand.add(fim(o) - c.inicio); }
  const ok = [...cand].filter(x => !conflitos(x).length).sort((x, y) => Math.abs(x - d) - Math.abs(y - d));
  return ok.length ? ok[0] : null;
}

// Adapted from PANDORA Gratuito 1.0.2, commit 8ea525b62651d3cd618de88edeed20f969befdf6.
// Copyright (C) 2026 Suavi. SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito.
// Internal MORPH adapter; see engine/motor-morph/LICENSE.md and engine/PROVENIENCIA.md.
const HYSTERESIS = 1.6;
const fim = (clip: { inicio: number; dur: number }) => clip.inicio + clip.dur;

export function imantarQuadro(frame: number, targets: { quadro: number; tipo: string }[], enabled = true, preso: number | null = null, distance = 9) {
  if (!enabled) return { quadro: frame, alvo: null as { quadro: number; tipo: string } | null };
  if (preso !== null && Math.abs(frame - preso) <= distance * HYSTERESIS) return { quadro: preso, alvo: targets.find(t => t.quadro === preso) ?? { quadro: preso, tipo: 'preso' } };
  let best: { distance: number; alvo: { quadro: number; tipo: string } } | null = null;
  for (const target of targets) {
    const d = Math.abs(frame - target.quadro);
    if (d > distance) continue;
    if (!best || d < best.distance - 0.01 || (Math.abs(d - best.distance) <= 0.01 && target.tipo === 'agulha')) best = { distance: d, alvo: target };
  }
  return best ? { quadro: best.alvo.quadro, alvo: best.alvo } : { quadro: frame, alvo: null };
}

export function deslocamentoSemColisao(clips: { id: string; inicio: number; dur: number; trilha: string }[], delta: number,
  others: { id: string; inicio: number; dur: number; trilha: string }[], targetTrack?: string): number | null {
  const conflicts = (d: number) => clips.some(c => {
    const start = c.inicio + d, end = fim(c) + d, track = targetTrack ?? c.trilha;
    return start < 0 || others.some(o => o.trilha === track && o.inicio < end && start < fim(o));
  });
  if (!conflicts(delta)) return delta;
  const candidates = new Set([-Math.min(...clips.map(c => c.inicio))]);
  for (const clip of clips) for (const other of others) if ((targetTrack ?? clip.trilha) === other.trilha) {
    candidates.add(other.inicio - fim(clip)); candidates.add(fim(other) - clip.inicio);
  }
  return [...candidates].filter(candidate => !conflicts(candidate)).sort((a, b) => Math.abs(a - delta) - Math.abs(b - delta))[0] ?? null;
}

export function apararQuadros(clip: { inicio: number; dur: number; entrada?: number; velocidade?: number }, side: 'esq' | 'dir', frame: number,
  neighbors: { inicio: number; dur: number }[], sourceFrames?: number) {
  const speed = clip.velocidade || 1, end = fim(clip), entrada = clip.entrada ?? 0;
  if (side === 'esq') {
    let limit = Math.max(0, ...neighbors.filter(other => fim(other) <= clip.inicio).map(fim));
    if (sourceFrames != null || entrada) limit = Math.max(limit, clip.inicio - Math.floor(entrada / speed));
    const start = Math.min(Math.max(frame, limit), end - 1);
    return { inicio: start, dur: end - start, entrada: Math.max(0, entrada + Math.round((start - clip.inicio) * speed)) };
  }
  const limit = Math.min(1e9, ...neighbors.filter(other => other.inicio >= end).map(other => other.inicio),
    ...(sourceFrames == null ? [] : [clip.inicio + Math.floor((sourceFrames - entrada) / speed)]));
  const nextEnd = Math.max(Math.min(frame, limit), clip.inicio + 1);
  return { inicio: clip.inicio, dur: nextEnd - clip.inicio, entrada };
}

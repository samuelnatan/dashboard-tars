// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";

// "sistema" (padrão: segue o Windows), "sempre" (anima mesmo com as animações do Windows desligadas) ou "nunca"
const CHAVE = "motor_morph.movimento";
const PARADO = "(prefers-reduced-motion: reduce)";
const ler = () => { try { const v = localStorage.getItem(CHAVE); return v === "sempre" || v === "nunca" ? v : "sistema"; } catch { return "sistema"; } };

export function useMovimento() {
  const [modo, setModo] = useState(ler);
  const [windowsParado, setWindowsParado] = useState(() => matchMedia(PARADO).matches);

  useEffect(() => {
    const m = matchMedia(PARADO), aoMudar = () => setWindowsParado(m.matches);
    m.addEventListener("change", aoMudar);
    return () => m.removeEventListener("change", aoMudar);
  }, []);

  // as transições do CSS olham estas classes (base-v2.css e extra.css); as do motion olham o MotionConfig do App
  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle("movimento-sempre", modo === "sempre");
    c.toggle("movimento-nunca", modo === "nunca");
  }, [modo]);

  const definir = v => {
    setModo(v);
    try { localStorage.setItem(CHAVE, v); } catch { /* sem localStorage a escolha vale só nesta aba */ }
  };
  return { modo, definir, windowsParado, parado: modo === "nunca" || (modo === "sistema" && windowsParado) };
}

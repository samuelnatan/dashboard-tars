// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { urlEfeito, urlMusica, urlSeu } from "./dados.js";

// um tocador só para a tela: o efeito vem da placa (a 1ª vez cria), a música e o som seu vêm direto do servidor
export function useTocador(avisar) {
  const audio = useRef(null);
  const atualRef = useRef(null);
  const criadas = useRef(new Map());
  const ocupado = useRef(false);
  const [atual, setAtual] = useState(null);
  const [tocando, setTocando] = useState(false);
  const [criando, setCriando] = useState(null);
  const [tempo, setTempo] = useState(0);
  const [total, setTotal] = useState(0);
  const [volume, setVolume] = useState(0.8);

  useEffect(() => {
    const a = new Audio();
    audio.current = a;
    const ev = {
      timeupdate: () => setTempo(a.currentTime || 0),
      loadedmetadata: () => setTotal(Number.isFinite(a.duration) ? a.duration : 0),
      play: () => setTocando(true),
      pause: () => setTocando(false),
      ended: () => setTocando(false),
    };
    for (const [n, f] of Object.entries(ev)) a.addEventListener(n, f);
    const urls = criadas.current;
    return () => {
      for (const [n, f] of Object.entries(ev)) a.removeEventListener(n, f);
      a.pause(); a.removeAttribute("src"); a.load();
      audio.current = null;
      urls.forEach(u => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  useEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume]);

  const falhou = useCallback(e => avisar((e && e.message) || "Não deu para tocar este som.", "erro"), [avisar]);

  const tocar = useCallback(async item => {
    const a = audio.current;
    if (!a || ocupado.current || !item) return;
    if (atualRef.current && atualRef.current.chave === item.chave && a.getAttribute("src")) {
      if (a.paused) a.play().catch(falhou); else a.pause();
      return;
    }
    a.pause(); a.removeAttribute("src");
    atualRef.current = item; setAtual(item); setTempo(0); setTotal(0);
    let src;
    if (item.tipo === "efeito") {
      src = criadas.current.get(item.id);
      if (!src) {
        ocupado.current = true; setCriando(item.chave);
        try { src = await urlEfeito(item.id); criadas.current.set(item.id, src); }
        catch (e) { falhou(e); return; }
        finally { ocupado.current = false; setCriando(null); }
      }
    } else src = item.tipo === "seu" ? urlSeu(item.arquivo) : urlMusica(item.caminho);
    // a tela pode ter fechado ou outro som ter sido escolhido enquanto a placa criava
    if (audio.current !== a || atualRef.current !== item) return;
    a.src = src;
    a.play().catch(falhou);
  }, [falhou]);

  const alternar = useCallback(() => { if (atualRef.current) tocar(atualRef.current); }, [tocar]);
  const buscar = useCallback(s => { const a = audio.current; if (a && a.getAttribute("src")) { a.currentTime = s; setTempo(s); } }, []);

  return { atual, tocando, criando, tempo, total, volume, setVolume, tocar, alternar, buscar };
}

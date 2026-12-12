// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { X } from "lucide-react";

// casca da janela: fecha com Esc ou clicando fora e devolve o foco a quem abriu
export default function Janela({ titulo, aoFechar, children, pe }) {
  const ref = useRef(null);
  const fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; }, [aoFechar]);
  useEffect(() => {
    const antes = document.activeElement;
    const el = ref.current && (ref.current.querySelector(".janela-corpo input:not([hidden]):not([type=file]), .janela-corpo select") || ref.current.querySelector("button"));
    if (el) el.focus();
    const tecla = ev => {
      if (ev.key === "Escape") { ev.stopPropagation(); fechar.current(); }
      if (ev.key !== "Tab" || !ref.current) return;
      // o Tab fica dentro da janela: sem isto o teclado ia parar nos botões da tela de trás
      const fs = [...ref.current.querySelectorAll("button:not([disabled]), input, select, textarea, a[href]")];
      const primeiro = fs[0], ultimo = fs[fs.length - 1], dentro = ref.current.contains(document.activeElement);
      if (!fs.length) return;
      if (ev.shiftKey && (!dentro || document.activeElement === primeiro)) { ev.preventDefault(); ultimo.focus(); }
      else if (!ev.shiftKey && (!dentro || document.activeElement === ultimo)) { ev.preventDefault(); primeiro.focus(); }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      if (antes && antes.focus) antes.focus();
    };
  }, []);
  // a janela é desenhada no <main> da tela, não onde foi chamada: cartão com vidro fosco (backdrop-filter) prende um
  // position: fixed dentro dele; e no <main> o CSS cercado da tela (classes e-...) continua valendo para o conteúdo
  return createPortal(
    <motion.div className="janela-fundo cx-janela-fundo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onMouseDown={ev => { if (ev.target === ev.currentTarget) aoFechar(); }}>
      <motion.div ref={ref} className="janela cx-janela" role="dialog" aria-modal="true" aria-labelledby="cx-janela-titulo"
        initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }}>
        <div className="janela-topo">
          <h2 id="cx-janela-titulo">{titulo}</h2>
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={aoFechar} aria-label="Fechar a janela" title="Fechar a janela"><X className="ico ico-p" /></button>
        </div>
        <div className="janela-corpo">{children}</div>
        <div className="janela-pe">{pe}</div>
      </motion.div>
    </motion.div>,
    document.querySelector("main.principal") || document.body
  );
}

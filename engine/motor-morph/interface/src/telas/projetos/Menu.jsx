// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// menu ⋯ do protótipo: fecha com Esc, clique fora ou escolha; as setas andam entre os itens
export default function Menu({ rotulo, classe = "", aoFechar, children }) {
  const ref = useRef(null);
  const fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; }, [aoFechar]);
  const [lado, setLado] = useState("");

  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect();
    let l = "";
    if (r.bottom > window.innerHeight - 16 && r.top - r.height > 80) l += " para-cima";
    if (r.left < 8) l += " para-direita";
    setLado(l);
  }, []);

  useEffect(() => {
    const el = ref.current;
    const itens = () => [...el.querySelectorAll('[role^="menuitem"]:not([disabled])')];
    const primeiro = itens()[0];
    if (primeiro) primeiro.focus();
    const foraDele = ev => { if (el.parentNode && !el.parentNode.contains(ev.target)) fechar.current(false); };
    const tecla = ev => {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fechar.current(true); return; }
      if (ev.key === "Tab") { fechar.current(false); return; }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
      ev.preventDefault();
      const l = itens(), i = l.indexOf(document.activeElement);
      const n = ev.key === "ArrowDown" ? (i + 1) % l.length : (i - 1 + l.length) % l.length;
      if (l[n]) l[n].focus();
    };
    document.addEventListener("mousedown", foraDele);
    el.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", foraDele); el.removeEventListener("keydown", tecla); };
  }, []);

  return (
    <div ref={ref} className={"menu-acoes" + (classe ? " " + classe : "") + lado} role="menu" aria-label={rotulo}
      onClick={ev => { if (ev.target.closest('[role="menuitem"]')) fechar.current(true); }}>
      {children}
    </div>
  );
}

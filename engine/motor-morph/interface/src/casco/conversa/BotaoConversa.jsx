// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AVATAR } from "./dados.js";

const CHAVE = "motor_morph_conversa_pos";

function limitar({ x, y }) {
  return {
    x: Math.round(Math.min(0, Math.max(-(innerWidth - 120), x))),
    y: Math.round(Math.min(0, Math.max(-(innerHeight - 120), y))),
  };
}

function lerPosicao() {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return limitar(p);
  } catch (e) {
    // posição guardada estragada: o botão volta ao canto
  }
  return { x: 0, y: 0 };
}

// botão flutuante da Pandorinha: um toque abre ou fecha a conversa; arrastado, muda de lugar e lembra onde ficou
export default function BotaoConversa({ aberta, projeto, novidade, aoAlternar, botaoRef }) {
  const [pos, setPos] = useState(lerPosicao);
  const [arrastando, setArrastando] = useState(false);
  const arraste = useRef(null);
  const soltouAgora = useRef(false);
  const texto = aberta ? "Fechar a conversa" : projeto ? "Conversar com a Motor MORPH sobre este vídeo" : "Conversar com a Motor MORPH";

  const descer = ev => {
    if (ev.button !== 0) return;
    arraste.current = { px: ev.clientX, py: ev.clientY, x: pos.x, y: pos.y, moveu: false, fim: pos };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const mover = ev => {
    const a = arraste.current;
    if (!a) return;
    const dx = ev.clientX - a.px, dy = ev.clientY - a.py;
    if (!a.moveu && Math.hypot(dx, dy) < 5) return;
    a.moveu = true;
    a.fim = limitar({ x: a.x + dx, y: a.y + dy });
    setArrastando(true);
    setPos(a.fim);
  };
  const subir = () => {
    const a = arraste.current;
    arraste.current = null;
    if (!a || !a.moveu) return;
    setArrastando(false);
    soltouAgora.current = true;
    setTimeout(() => { soltouAgora.current = false; }, 0);
    try { localStorage.setItem(CHAVE, JSON.stringify(a.fim)); } catch (e) { /* sem armazenamento: só não lembra o lugar */ }
  };
  const clicar = () => {
    if (soltouAgora.current) { soltouAgora.current = false; return; }
    aoAlternar();
  };

  return (
    <button type="button" ref={botaoRef} className={arrastando ? "conversa-botao arrastando" : "conversa-botao"}
      style={{ translate: `${pos.x}px ${pos.y}px` }} aria-controls="conversa-gaveta" aria-expanded={aberta}
      aria-label={texto} title={texto} onPointerDown={descer} onPointerMove={mover} onPointerUp={subir} onPointerCancel={subir} onClick={clicar}>
      <img src={AVATAR} alt="" draggable="false" />
      <span className="conversa-novidade" aria-hidden="true" hidden={!novidade} />
      <span className="conversa-dica" aria-hidden="true">{texto}</span>
    </button>
  );
}

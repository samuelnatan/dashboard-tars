// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";

// confirmação na própria tela: o botão vira "Sim, ..." / "Não" (nada de janela do navegador)
export default function DoisToques({ children, sim, pergunta, aoConfirmar, disabled, className = "bt bt-pequeno", title, ...resto }) {
  const [armado, setArmado] = useState(false);
  const [rodando, setRodando] = useState(false);
  const confirmar = async () => {
    setRodando(true);
    try { await aoConfirmar(); } finally { setRodando(false); setArmado(false); }
  };
  if (!armado) {
    return (
      <button type="button" className={className} disabled={disabled || rodando} title={title} onClick={() => setArmado(true)} {...resto}>{children}</button>
    );
  }
  return (
    <span className="lt-confirma" role="group" aria-label={pergunta || sim}>
      {pergunta && <span className="texto-p">{pergunta}</span>}
      <button type="button" className={className + " lt-sim"} onClick={confirmar} disabled={rodando} autoFocus>{rodando ? "Um momento…" : sim}</button>
      <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setArmado(false)} disabled={rodando}>Não</button>
    </span>
  );
}

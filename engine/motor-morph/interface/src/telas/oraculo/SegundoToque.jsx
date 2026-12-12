// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";

// apagar pede o segundo toque na própria tela: o botão vira "Sim, apagar" / "Não", dizendo o que some
export default function SegundoToque({ aviso, aoConfirmar, rotuloAria, className = "bt bt-pequeno oc-perigo", children, ...resto }) {
  const [pedindo, setPedindo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const botao = useRef(null);
  const sim = useRef(null);
  const voltar = useRef(false);

  useEffect(() => {
    if (pedindo && sim.current) sim.current.focus();
    if (!pedindo && voltar.current && botao.current) { voltar.current = false; botao.current.focus(); }
  }, [pedindo]);

  const nao = () => { voltar.current = true; setPedindo(false); };
  const confirmar = async () => {
    setOcupado(true);
    try { await aoConfirmar(); } finally { setOcupado(false); setPedindo(false); }
  };

  if (!pedindo) {
    return (
      <button ref={botao} type="button" className={className} aria-label={rotuloAria} title={rotuloAria} onClick={() => setPedindo(true)} {...resto}>
        {children}
      </button>
    );
  }
  return (
    <div className="oc-confirma" role="group" aria-label="Confirmar antes de apagar"
      onKeyDown={ev => { if (ev.key === "Escape" && !ocupado) { ev.stopPropagation(); nao(); } }}>
      <p>{aviso}</p>
      <div className="fila">
        <button ref={sim} type="button" className="bt bt-pequeno oc-perigo" disabled={ocupado} onClick={confirmar}>
          {ocupado ? "Apagando…" : "Sim, apagar"}
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled={ocupado} onClick={nao}>Não</button>
      </div>
    </div>
  );
}

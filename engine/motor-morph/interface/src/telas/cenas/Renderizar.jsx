// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { api } from "../../api.js";
import { U } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";

// o rodar("render_cenas", false) da tela clássica: busca, confere e renderiza só as cenas que mudaram.
// Usa a placa de vídeo, por isso pede o segundo toque antes (a clássica perguntava com a janela do navegador).
export default function Renderizar({ id, pergunta, className = "bt bt-pequeno", desligado, aoFeito, children, ...resto }) {
  const avisar = useAvisar();
  const [confirma, setConfirma] = useState(false);
  const [indo, setIndo] = useState(false);
  const mandar = async () => {
    setConfirma(false);
    setIndo(true);
    try {
      await api("/api/projetos/" + U(id) + "/etapa", { ate: "render_cenas", refazer: false });
      avisar("Começou: a placa de vídeo refaz só as cenas que mudaram.");
      if (aoFeito) await aoFeito();
    } catch (e) {
      avisar(e.message || String(e), "erro");
    } finally {
      setIndo(false);
    }
  };
  if (confirma) return (
    <span className="fila" role="group" aria-label={pergunta}>
      <span className="texto-p">{pergunta}</span>
      <button type="button" className="bt bt-pequeno bt-principal" onClick={mandar}>Sim, usar a placa</button>
      <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setConfirma(false)}>Não</button>
    </span>
  );
  return <button type="button" className={className} disabled={desligado || indo} onClick={() => setConfirma(true)} {...resto}>{children}{indo ? " · mandando…" : ""}</button>;
}

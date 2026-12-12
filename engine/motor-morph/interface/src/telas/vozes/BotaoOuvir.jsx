// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Pause, Play } from "lucide-react";

// o botão "ouvir com ondinha" do protótipo; a onda só mexe enquanto toca
export default function BotaoOuvir({ tocando, aoClicar, rotulo, className = "" }) {
  return (
    <button type="button" className={`vb-ouvir${tocando ? " tocando" : ""} ${className}`} onClick={aoClicar} aria-label={tocando ? "Parar de ouvir" : rotulo} title={tocando ? "Parar de ouvir" : rotulo}>
      <span className="vb-ouvir-bola" aria-hidden="true">{tocando ? <Pause className="ico" /> : <Play className="ico" />}</span>
      <svg className="vb-onda" viewBox="0 0 64 20" aria-hidden="true">
        <path d="M3 8v4M7 5v10M11 7v6M15 3v14M19 6v8M23 9v2M27 4v12M31 7v6M35 2v16M39 6v8M43 8v4M47 5v10M51 7v6M55 4v12M59 8v4" />
      </svg>
      <span className="vb-ouvir-tempo">{tocando ? "tocando" : "ouvir"}</span>
    </button>
  );
}

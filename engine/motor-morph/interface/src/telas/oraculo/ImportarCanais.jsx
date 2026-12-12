// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { importChannels } from "./nucleo.js";
import { erroDe } from "./acoes.js";

// arquivo de canais do Oráculo (JSON): importChannels confere tudo antes de qualquer gravação
export default function ImportarCanais({ oraculo, className = "bt" }) {
  const avisar = useAvisar();
  const arquivo = useRef(null);
  const [rodando, setRodando] = useState(false);
  const escolhido = async ev => {
    const [f] = ev.target.files || [];
    ev.target.value = "";
    if (!f) return;
    setRodando(true);
    try {
      const lista = importChannels(await f.text(), oraculo.canais);
      const novos = await oraculo.importar(lista);
      avisar(novos.length + (novos.length === 1 ? " canal importado." : " canais importados."));
    } catch (e) {
      avisar(erroDe(e), "erro");
      oraculo.recarregar();
    } finally {
      setRodando(false);
    }
  };
  return (
    <>
      <button type="button" className={className} data-fn="oraculo_importar_canais" disabled={rodando}
        onClick={() => arquivo.current && arquivo.current.click()} title="Importar canais de um arquivo JSON do Oráculo">
        <Upload className="ico ico-p" aria-hidden="true" />{rodando ? "Importando…" : "Importar canais"}
      </button>
      <input ref={arquivo} type="file" accept=".json,application/json" hidden tabIndex={-1}
        aria-label="Arquivo de canais do Oráculo (JSON)" onChange={escolhido} />
    </>
  );
}

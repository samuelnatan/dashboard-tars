// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Copy } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { PEDIDO, altura, copiarTexto, jsonPlugue, tomlPlugue } from "./dadosCerebros.js";

export default function CerebrosPlugue({ g, menos }) {
  const avisar = useAvisar();
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState("");
  const tem = !!g.comando;
  const json = tem ? jsonPlugue(g) : "", toml = tem ? tomlPlugue(g) : "";

  async function copiar(qual, texto, msg) {
    try {
      await copiarTexto(texto);
      setCopiado(qual);
      avisar(msg);
      setTimeout(() => setCopiado(c => (c === qual ? "" : c)), 1600);
    } catch (e) {
      avisar(e.message, "erro");
    }
  }
  const rot = (qual, texto) => (copiado === qual ? "Copiado" : texto);

  return (
    <div className="cartao compacto cb-plugue" data-fn="cx_plugue">
      {!tem && <p className="texto-p cb-at">O comando do plugue ainda não está disponível: o MOTOR MORPH não devolveu como se ligar a ele.</p>}
      <div className="fila">
        <button type="button" className="bt bt-pequeno" onClick={() => copiar("json", json, "Copiado.")} disabled={!tem}>
          <Copy className="ico ico-p" aria-hidden="true" /><span>{rot("json", "Copiar JSON")}</span>
        </button>
        <button type="button" className="bt bt-pequeno" onClick={() => copiar("toml", toml, "Copiado.")} disabled={!tem}>
          <Copy className="ico ico-p" aria-hidden="true" /><span>{rot("toml", "Copiar TOML")}</span>
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => copiar("pedido", PEDIDO, "Pedido copiado: cole na sua IA e complete com o tema.")}>
          <Copy className="ico ico-p" aria-hidden="true" /><span>{rot("pedido", "Copiar o pedido para a IA")}</span>
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" aria-expanded={aberto} aria-controls="cb-plugue-codigo" onClick={() => setAberto(a => !a)}>
          <ChevronDown className={"ico ico-p cb-seta" + (aberto ? " cb-virada" : "")} aria-hidden="true" />
          {aberto ? "Esconder o plugue" : "Ver o plugue e as instruções"}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div id="cb-plugue-codigo" className="cb-painel" {...altura(menos)}>
            <div className="cb-codigo">
              <label className="rotulo" htmlFor="cb-json">JSON (Antigravity e parecidos)</label>
              <textarea id="cb-json" className="campo" rows={7} readOnly value={json} spellCheck="false" />
              <label className="rotulo" htmlFor="cb-toml">TOML (Codex)</label>
              <textarea id="cb-toml" className="campo" rows={3} readOnly value={toml} spellCheck="false" />
              {g.instrucoes
                ? <p className="texto-p">Instruções que a IA recebe: {g.instrucoes}</p>
                : <p className="texto-p">As instruções que a IA recebe ainda não estão disponíveis.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

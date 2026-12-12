// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Undo2 } from "lucide-react";
import { useAvisar } from "../avisos.jsx";
import { desfazerRegra, destinoDaAcao, nomeDaEtapa, produzirAte } from "./dados.js";

// botões que a Motor MORPH sugere numa mensagem: ir ao passo, abrir tela, produzir até a etapa, desfazer a regra aprendida ou
// (no chat de suporte da gratuita) abrir o cartão de um conserto na janela Conserte o MOTOR MORPH, que pede Fazer ou Pular
export default function AcoesDaMensagem({ acoes, projeto, ir, aoTirar, aoProduziu }) {
  const avisar = useAvisar();
  const calmo = useReducedMotionConfig();
  const [pergunta, setPergunta] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const lista = (acoes || []).map((a, k) => [a, k]);
  if (!lista.length) return null;
  const normais = lista.filter(([a]) => a.tipo !== "desfazer");
  const regras = lista.filter(([a]) => a.tipo === "desfazer");

  const clicar = a => {
    if (a.tipo === "conserto") { window.dispatchEvent(new CustomEvent("motor_morph:conserte", { detail: a.valor })); return; }
    const destino = destinoDaAcao(a, projeto);
    if (destino) { ir(destino); return; }
    if (a.tipo === "etapa" && projeto) setPergunta(a);
  };
  const produzir = async () => {
    setOcupado(true);
    try {
      await produzirAte(projeto, pergunta.valor);
      avisar("Produção começou.");
      setPergunta(null);
      aoProduziu();
    } catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setOcupado(false); }
  };
  const desfazer = async a => {
    setOcupado(true);
    try {
      await desfazerRegra(a.valor);
      avisar("Regra desfeita.");
      aoTirar();
    } catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setOcupado(false); }
  };

  return (
    <>
      {normais.length > 0 && (
        <div className="msg-acoes" data-fn="conversa_acoes">
          {normais.map(([a, k], n) => (
            <button key={k} type="button" className={n ? "bt bt-pequeno bt-fantasma" : "bt bt-pequeno bt-principal"}
              disabled={ocupado || (a.tipo === "etapa" && !projeto)} aria-expanded={a.tipo === "etapa" ? pergunta === a : undefined}
              onClick={() => clicar(a)}>
              {a.rotulo}
            </button>
          ))}
        </div>
      )}
      <AnimatePresence initial={false}>
        {pergunta && (
          <motion.div key="pergunta" className="cv-confirma" role="group" aria-label="Confirmar a produção"
            initial={calmo ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={calmo ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.22 }}>
            <p>Produzir até “{nomeDaEtapa(pergunta.valor)}”? Pode usar a placa de vídeo e a IA.</p>
            <div className="msg-acoes">
              <button type="button" className="bt bt-pequeno bt-principal" disabled={ocupado} onClick={produzir}>
                {ocupado ? "Começando…" : "Sim, produzir"}
              </button>
              <button type="button" className="bt bt-pequeno bt-fantasma" disabled={ocupado} onClick={() => setPergunta(null)}>Não</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {regras.length > 0 && (
        <div data-fn="conversa_aprendi">
          <div className="msg-acoes" data-fn="conversa_desfazer_regra">
            {regras.map(([a, k]) => (
              <button key={k} type="button" className="bt bt-pequeno bt-fantasma" disabled={ocupado} onClick={() => desfazer(a)}>
                <Undo2 className="ico" />{a.rotulo}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { FileText } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { entrada } from "./comum.js";
import { BRIEF_FIELDS } from "./nucleo.js";
import { salvarCanal } from "./acoes.js";

const valoresDe = b => Object.fromEntries(Object.keys(BRIEF_FIELDS).map(k => [k, String((b && b[k]) ?? "")]));
// briefing digitado e ainda não salvo, por canal: ir a outra aba do Oráculo e voltar não perde o texto (vale até fechar o MOTOR MORPH)
const rascunhos = new Map();

// o briefing do canal: o que guia os conteúdos (quem chama troca a key ao trocar de canal)
export default function FichaBriefing({ oraculo, canal }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [valores, setValores] = useState(() => rascunhos.get(canal.id) ?? valoresDe(canal.briefing));
  const [salvando, setSalvando] = useState(false);
  const guardados = valoresDe(canal.briefing);
  const mudou = Object.keys(BRIEF_FIELDS).some(k => valores[k] !== guardados[k]);
  useEffect(() => { if (mudou) rascunhos.set(canal.id, valores); else rascunhos.delete(canal.id); }, [mudou, valores, canal.id]);

  const enviar = async ev => {
    ev.preventDefault();
    if (salvando) return;
    const atual = oraculo.canais.find(c => c.id === canal.id);
    if (!atual) return;
    setSalvando(true);
    const salvo = await salvarCanal(oraculo, avisar, { ...atual, briefing: { ...(atual.briefing || {}), ...valores } }, "Briefing salvo.");
    setSalvando(false);
    if (salvo) setValores(valoresDe(salvo.briefing));
  };

  return (
    <motion.section className="cartao" aria-label="Briefing" {...entrada(reduzir, 1, true)}>
      <div className="cartao-cab">
        <h3 className="titulo-secao or-cab-titulo"><FileText className="ico" aria-hidden="true" /><span className="reticencias">Briefing</span></h3>
        <span className="texto-p">O que guia os conteúdos de {canal.name}</span>
      </div>
      <form className="oc-form" onSubmit={enviar} data-fn="oraculo_briefing">
        {Object.entries(BRIEF_FIELDS).map(([campo, rotulo]) => (
          <label key={campo} className="oc-campo">
            <span>{rotulo}</span>
            <textarea className="campo oc-briefing-texto" rows={3} value={valores[campo]} placeholder={"Adicionar " + rotulo.toLowerCase() + "…"}
              onChange={ev => { const v = ev.target.value; setValores(x => ({ ...x, [campo]: v })); }} />
            {campo === "guidelines" && <span className="texto-p oc-contagem">{valores.guidelines.length} caracteres</span>}
          </label>
        ))}
        <div className="or-briefing-pe">
          <span className="texto-p">{mudou ? "Há mudanças ainda não salvas." : "As alterações ficam neste canal."}</span>
          <button type="submit" className="bt bt-principal" disabled={salvando}>{salvando ? "Salvando…" : "Salvar briefing"}</button>
        </div>
      </form>
    </motion.section>
  );
}

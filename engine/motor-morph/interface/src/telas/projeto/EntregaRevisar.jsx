// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { MessageSquare, RefreshCw } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import EntregaRevisao from "./EntregaRevisao.jsx";
import EntregaIdiomas from "./EntregaIdiomas.jsx";
import { Breve } from "./EntregaPecas.jsx";

const ABAS = [["coment", "Comentários por trecho"], ["revisao", "Revisão automática"], ["idiomas", "Outros idiomas"]];

export default function EntregaRevisar({ p, id, atualizar, aoMarcas }) {
  const [aba, setAba] = useState("revisao");
  const [conta, setConta] = useState(0);
  const reduzir = useReducedMotionConfig();
  const setas = ev => {
    const i = ABAS.findIndex(([k]) => k === aba);
    const j = ev.key === "ArrowRight" ? (i + 1) % ABAS.length : ev.key === "ArrowLeft" ? (i + ABAS.length - 1) % ABAS.length : -1;
    if (j < 0) return;
    ev.preventDefault();
    setAba(ABAS[j][0]);
    const el = document.getElementById("en-a-" + ABAS[j][0]);
    if (el) el.focus();
  };
  return (
    <section className="cartao en-revisar" aria-label="Revisar o vídeo">
      <LayoutGroup id="en-abas">
        <div className="abas aba-desliza" role="tablist" aria-label="Revisar o vídeo" onKeyDown={setas}>
          {ABAS.map(([k, n]) => (
            <button key={k} type="button" role="tab" id={"en-a-" + k} aria-selected={aba === k} aria-controls={"en-p-" + k} tabIndex={aba === k ? 0 : -1}
              className={"aba" + (aba === k ? " ativo" : "")} onClick={() => setAba(k)}>
              {n}{k === "revisao" && conta > 0 && <span className="en-conta coral">{conta}</span>}
              {aba === k && <motion.span layoutId="en-aba-risco" className="aba-risco" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
            </button>
          ))}
        </div>
      </LayoutGroup>

      <div id="en-p-coment" role="tabpanel" aria-labelledby="en-a-coment" hidden={aba !== "coment"}>
        <div className="en-aba-cab">
          <p className="texto-p">Diga o que mudar. A Motor MORPH refaz só aquele pedaço.</p>
          <div className="en-cab-acao">
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="pr_trocar_uma_peca_do_video">
              <RefreshCw className="ico ico-p" />Atualizar trecho alterado <Breve />
            </button>
            <span className="texto-p">Regrava só o pedaço e junta ao vídeo</span>
          </div>
        </div>
        <div className="vazio en-vazio">
          <div className="vazio-ico"><MessageSquare className="ico" /></div>
          <h3>Os comentários por trecho ficam na linha do tempo</h3>
          <p>Abra a linha do tempo, pare no ponto do vídeo e escreva o que mudar ali.</p>
          <a className="bt" href={hrefDe("/p/" + U(id) + "/linha")} data-fn="pr_comentario_trecho">
            <MessageSquare className="ico ico-p" />Comentar um trecho na linha do tempo
          </a>
        </div>
      </div>

      <div id="en-p-revisao" role="tabpanel" aria-labelledby="en-a-revisao" hidden={aba !== "revisao"}>
        <EntregaRevisao p={p} id={id} atualizar={atualizar} aoMarcas={aoMarcas} aoConta={setConta} />
      </div>

      <div id="en-p-idiomas" role="tabpanel" aria-labelledby="en-a-idiomas" hidden={aba !== "idiomas"}>
        <EntregaIdiomas p={p} id={id} atualizar={atualizar} />
      </div>
    </section>
  );
}

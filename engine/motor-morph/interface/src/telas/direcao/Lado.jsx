// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, Flag, ShieldCheck } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { ESTADO, salvarCena } from "./dados.js";
import Guias from "./Guias.jsx";
import Takes from "./Takes.jsx";
import EstiloArte from "./EstiloArte.jsx";
import Personagens from "./Personagens.jsx";
import Montagem from "./Montagem.jsx";
import Avatar from "./Avatar.jsx";

const ABAS = [["direcao", "Direção"], ["visual", "Visual"], ["avatar", "Avatar"]];

function Decisao({ id, c, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState("");
  const st = ESTADO[c.estado] || ESTADO.pendente;
  const marcar = async estado => {
    setOcupado(estado);
    try {
      await salvarCena(id, c.n, { estado });
      avisar(estado === "aprovada" ? `Cena ${c.n + 1} aprovada.` : `Cena ${c.n + 1} marcada a revisar.`);
      await aoMudou();
    } catch (e) { avisar(e.message, "erro"); }
    finally { setOcupado(""); }
  };
  return (
    <section className="cartao compacto dv-decisao" data-fn="pr_storyboard_marcar" aria-label={`Decisão da cena ${c.n + 1}`}>
      <div className="cartao-cab"><span className="rotulo">Cena {c.n + 1}</span><span className={st[1]} role="status">{st[0]}</span></div>
      <p className="texto-p">Confira o plano antes de aprovar.</p>
      <div className="pilha">
        <button type="button" className="bt" onClick={() => marcar("rever")} disabled={bloqueado || !!ocupado || c.estado === "rever"}>
          <Flag className="ico ico-p" />{ocupado === "rever" ? "Marcando…" : "Marcar a revisar"}</button>
        <button type="button" className="bt bt-principal" onClick={() => marcar("aprovada")} disabled={bloqueado || !!ocupado || c.estado === "aprovada"}>
          <Check className="ico ico-p" />{ocupado === "aprovada" ? "Marcando…" : "Marcar como aprovada"}</button>
      </div>
    </section>
  );
}

export default function Lado({ id, p, sb, cs, c, aba, aoAba, bloqueado, aoMudou, prev, aoPrev }) {
  const reduzir = useReducedMotionConfig();
  const teclas = ev => {
    const i = ABAS.findIndex(x => x[0] === aba);
    const j = ev.key === "ArrowRight" ? (i + 1) % ABAS.length : ev.key === "ArrowLeft" ? (i + ABAS.length - 1) % ABAS.length : null;
    if (j === null) return;
    ev.preventDefault();
    aoAba(ABAS[j][0]);
    const b = document.getElementById("dv-aba-" + ABAS[j][0]);
    if (b) b.focus();
  };
  const comum = { id, p, bloqueado, aoMudou };
  return (
    <aside className="dv-lado" aria-label="Direção do vídeo">
      <LayoutGroup id="dv-abas">
        <div className="abas aba-desliza dv-lado-abas" role="tablist" aria-label="Ajustes da direção" onKeyDown={teclas}>
          {ABAS.map(([k, n]) => (
            <button key={k} type="button" role="tab" id={"dv-aba-" + k} aria-selected={aba === k} aria-controls={"dv-painel-" + k}
              tabIndex={aba === k ? 0 : -1} className={"aba" + (aba === k ? " ativo" : "")} onClick={() => aoAba(k)}>
              {n}
              {aba === k && <motion.span layoutId="dv-aba-risco" className="aba-risco" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
            </button>
          ))}
        </div>
      </LayoutGroup>

      {ABAS.map(([k]) => (
        <motion.div key={k} id={"dv-painel-" + k} role="tabpanel" aria-labelledby={"dv-aba-" + k} hidden={aba !== k} className="dv-lado-painel"
          initial={false} animate={aba === k ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }} transition={{ duration: reduzir ? 0 : 0.22 }}>
          {k === "direcao" && (
            <>
              <section className="cartao compacto em-breve" aria-disabled="true">
                <div className="cartao-cab"><span className="rotulo">Regra do canal</span><ShieldCheck className="ico ico-p" /></div>
                <p className="texto-p">As regras do canal ainda não aparecem aqui.</p>
                <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">Editar regra<span className="selo selo-breve">em breve</span></button>
              </section>
              <Guias {...comum} sb={sb} />
              <Takes {...comum} />
            </>
          )}
          {k === "visual" && (
            <>
              <EstiloArte {...comum} />
              <Personagens {...comum} cs={cs} />
              <Montagem {...comum} cs={cs} prev={prev} aoPrev={aoPrev} />
            </>
          )}
          {k === "avatar" && <Avatar {...comum} />}
        </motion.div>
      ))}

      {c && <Decisao id={id} c={c} bloqueado={bloqueado} aoMudou={aoMudou} />}
    </aside>
  );
}

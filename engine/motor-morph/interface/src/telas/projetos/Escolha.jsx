// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import Menu from "./Menu.jsx";

// chip com seta do protótipo: abre as opções; a marca desliza até a escolhida
export default function Escolha({ id, icone: Icone, rotulo, valor, opcoes, aoMudar }) {
  const calmo = useReducedMotionConfig();
  const [aberto, setAberto] = useState(false);
  const bt = useRef(null);
  const atual = opcoes.find(([v]) => v === valor);
  const fechar = volta => { setAberto(false); if (volta && bt.current) bt.current.focus(); };

  return (
    <div className="acoes">
      <button ref={bt} type="button" className={"chip" + (valor ? " ativo" : "")} aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
        <Icone className="ico" />{valor && atual ? `${rotulo}: ${atual[1]}` : rotulo}<ChevronDown className="ico seta" />
      </button>
      {aberto && (
        <Menu rotulo={rotulo} classe="menu-escolha para-direita" aoFechar={fechar}>
          <LayoutGroup id={"escolha-" + id}>
            {opcoes.map(([v, n]) => (
              <button key={v || "todos"} type="button" role="menuitemradio" aria-checked={v === valor} onClick={() => aoMudar(v)}>
                {v === valor && <motion.span layoutId="marca" className="marca-escolha" transition={calmo ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} />}
                <span className="mi"><span>{n}</span></span>
                {v === valor && <Check className="ico" />}
              </button>
            ))}
          </LayoutGroup>
        </Menu>
      )}
    </div>
  );
}

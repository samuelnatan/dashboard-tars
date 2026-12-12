// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Box, Palette, Upload } from "lucide-react";
import "../../estilo/estilos-extras.css";
import { hrefDe } from "../../rota.js";
import Topo from "./Topo.jsx";
import CriarEstilo from "./CriarEstilo.jsx";
import ImportarCorpo from "./ImportarCorpo.jsx";
import PersonagensAba from "./PersonagensAba.jsx";
import PersonagensLista from "./PersonagensLista.jsx";
import { ABAS, abaInicial } from "./dados.js";

const ICONE = { criar: Palette, importar: Upload, personagens: Box };

export default function KitEstilo({ query }) {
  const [aba, setAba] = useState(() => abaInicial(query));
  const reduzir = useReducedMotionConfig();

  // setas do teclado andam entre as abas, como num seletor
  const teclas = ev => {
    const d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    ev.preventDefault();
    const i = ABAS.findIndex(a => a.id === aba);
    const n = ABAS[(i + d + ABAS.length) % ABAS.length].id;
    setAba(n);
    const el = document.getElementById("ek-tab-" + n);
    if (el) el.focus();
  };

  const abrirPersonagens = () => {
    setAba("personagens");
    const p = document.querySelector("main.principal");
    if (p) p.scrollTo({ top: 0, behavior: reduzir ? "auto" : "smooth" });
  };

  return (
    <div className="ek-tela">
      <Topo migalha="⚡ Kit de estilo e Personagens 3D" titulo="Kit de estilo" chave="motor_morph.faixa.estilos-kit"
        subtitulo="Crie, importe e confira estilos de animação, e dê vida a personagens 3D para os seus vídeos."
        faixa="aqui “estilo” é o jeito do desenho da animação (não é o motion, a legenda nem a imagem gerada). Crie do zero, importe um pacote ou traga o visual de um estudo do Mímico, confira no teste e aplique num projeto. Esta parte ainda está sendo construída: o que tem o selo “em breve” ainda não funciona.">
        <a href={hrefDe("/estilos/importar")} className="bt"><Upload className="ico" />Importar estilo</a>
      </Topo>

      <LayoutGroup id="ek-abas">
        <div className="abas aba-desliza ek-abas" role="tablist" aria-label="Kit de estilo" onKeyDown={teclas}>
          {ABAS.map(a => {
            const Ico = ICONE[a.id];
            const ativo = a.id === aba;
            return (
              <button key={a.id} type="button" id={"ek-tab-" + a.id} className={ativo ? "aba ativo" : "aba"} role="tab"
                aria-selected={ativo} aria-controls={"ek-aba-" + a.id} tabIndex={ativo ? 0 : -1} onClick={() => setAba(a.id)}>
                <Ico className="ico ico-p" />{a.rotulo}
                {ativo && <motion.span className="aba-risco" layoutId="ek-aba-risco" transition={{ duration: reduzir ? 0 : 0.3 }} />}
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      <section id={"ek-aba-" + aba} role="tabpanel" aria-labelledby={"ek-tab-" + aba}>
        {aba === "criar" && <CriarEstilo />}
        {aba === "importar" && <ImportarCorpo />}
        {aba === "personagens" && <PersonagensAba />}
      </section>

      <PersonagensLista mostrarAbrir={aba !== "personagens"} aoAbrir={abrirPersonagens} />
    </div>
  );
}

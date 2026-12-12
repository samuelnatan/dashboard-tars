// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { Trilha } from "../../casco/Projeto.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import CamposIdeia from "./CamposIdeia.jsx";
import FormatoJeito from "./FormatoJeito.jsx";
import ResumoPlano from "./ResumoPlano.jsx";
import { CASCATA, ITEM, autoNovo, guardarAutoNovo } from "./comum.js";
import { CAMPOS, TIPOS, anotar, canaisDe, criarProjeto, valoresDe } from "./dados.js";
import "../../estilo/projeto.css";

// /novo/longo: a ideia antes de existir o projeto; "Continuar" cria o rascunho sem produzir nada
export default function NovoLongo({ config, fila, ir }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [v, setV] = useState(() => valoresDe({}));
  const [tipo, setTipo] = useState("");
  const [auto, setAuto] = useState(autoNovo);
  const [criando, setCriando] = useState(false);
  const [erroTema, setErroTema] = useState("");
  const tema = useRef(null);
  useEffect(() => { if (tema.current) tema.current.focus(); }, []);

  const canais = canaisDe(config && config.dados, "");
  const mudar = (k, valor) => { if (k === "titulo") setErroTema(""); setV(x => ({ ...x, [k]: valor })); };
  const escolherAuto = lig => { setAuto(lig); guardarAutoNovo(lig); };

  async function criar() {
    const c = Object.fromEntries(CAMPOS.map(([k]) => [k, String(v[k] || "").trim()]));
    if (v.canal) c.canal = v.canal;
    if (tipo) c.tipo_video = tipo;
    if (!c.titulo) { setErroTema("Escreva o tema do vídeo."); if (tema.current) tema.current.focus({ preventScroll: true }); avisar("Escreva o tema do vídeo.", "erro"); return; }
    setCriando(true);
    try {
      const n = await criarProjeto(c, auto);
      await anotar(n.nome, c.texto ? `${c.titulo}\n${c.texto}` : c.titulo);
      if (fila && fila.recarregar) fila.recarregar();
      ir("/p/" + U(n.nome) + "/referencia");
    } catch (e) {
      avisar(e.message, "erro");
      setCriando(false);
    }
  }

  const nomeTipo = (TIPOS.find(t => t[0] === tipo) || [])[1];
  const linhas = [["Formato", "16:9 · Longo"], ["Jeito", auto ? "100% automático" : "Passo a passo"], ["Tipo", nomeTipo || "a escolher"],
    ["Idioma", v.idioma.trim() || "Português (Brasil)"], ["Canal", v.canal || "nenhum"], ["Capa", v.texto_capa.trim() ? `“${v.texto_capa.trim()}”` : "a IA escolhe"]];

  return (
    <div className="novo-col proj-col">
      <header className="topo-plano">
        <div className="barra-etapas">
          <a href={hrefDe("/")} className="bt bt-fantasma bt-pequeno voltar"><ArrowLeft className="ico ico-p" />Início</a>
          <Trilha p={null} etapa="ideia" />
        </div>
        <div>
          <span className="rotulo">Novo vídeo · o plano</span>
          <h1 className="titulo-cursivo">Vídeo longo</h1>
          <p className="subtitulo">16:9 · me conta a ideia. O tamanho, o motion, o material e a voz vêm depois, um passo de cada vez.</p>
        </div>
      </header>

      <div className="plano">
        <motion.div className="secoes" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
          <motion.h2 variants={ITEM} className="grupo-cab"><span className="grupo-num">1</span>A ideia</motion.h2>
          <motion.section variants={ITEM} className="cartao" aria-labelledby="t-ideia">
            <CamposIdeia v={v} mudar={mudar} canais={canais} canaisErro={config && config.erro}
              aoTentarCanais={() => config && config.recarregar && config.recarregar()}
              tipo={tipo} aoTipo={t => setTipo(x => (x === t ? "" : t))} ocupado={criando ? "tipo" : ""} temaRef={tema} erroTema={erroTema} />
          </motion.section>
          <FormatoJeito auto={auto} aoAuto={escolherAuto} ocupado={criando} />
        </motion.div>

        <ResumoPlano nome={v.titulo.trim() || "Novo vídeo"} estado="Rascunho · nada roda ainda" linhas={linhas}>
          <button type="button" className="bt bt-principal" onClick={criar} disabled={criando}>
            {criando ? "Criando o rascunho…" : "Continuar"}<ArrowRight className="ico" />
          </button>
          <p className="resumo-nota">Nada roda ainda: o projeto nasce como rascunho e só produz quando você mandar.</p>
          <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/")}>Voltar</a>
        </ResumoPlano>
      </div>
    </div>
  );
}

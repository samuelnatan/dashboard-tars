// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import Projeto from "../../casco/Projeto.jsx";
import { hrefDe } from "../../rota.js";
import { U, configurar, useProjeto } from "../../projeto.js";
import CamposIdeia from "./CamposIdeia.jsx";
import FormatoJeito from "./FormatoJeito.jsx";
import ResumoPlano from "./ResumoPlano.jsx";
import { CASCATA, ITEM, estruturaDe, fmt, frase, minutos, refsCheias, useNomesEstilo } from "./comum.js";
import { TIPOS, canaisDe, lerPedido, mudarAutomatico, valoresDe } from "./dados.js";
import "../../estilo/projeto.css";

// /p/:id/ideia: cada linha grava sozinha quando a pessoa sai dela (POST /api/projetos/<id>/config)
export default function Ideia({ params, config, fila }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const nomes = useNomesEstilo(!!p);
  const [v, setV] = useState(null);
  const [pedido, setPedido] = useState("");
  const [ocupado, setOcupado] = useState("");

  useEffect(() => { setV(null); }, [id]);
  useEffect(() => {
    let vivo = true;
    lerPedido(id).then(t => { if (vivo) setPedido(t); }).catch(() => { if (vivo) setPedido(""); });
    return () => { vivo = false; };
  }, [id]);

  if (!p) {
    return erro ? (
      <div className="novo-col proj-col"><div className="cartao proj-erro" role="alert">
        <p>Não deu para abrir o projeto: {erro}</p>
        <button type="button" className="bt" onClick={recarregar}>Tentar de novo</button>
      </div></div>
    ) : <div className="novo-col proj-col"><p className="texto-2" role="status">Carregando o projeto…</p></div>;
  }

  const e = p.entrada || {};
  const vals = v || valoresDe(e);
  const mudar = (k, valor) => setV(x => ({ ...(x || valoresDe(e)), [k]: valor }));

  async function sair(k, valor) {
    const val = String(valor === undefined ? vals[k] : valor).trim();
    const antes = k === "idioma" ? (e.idioma || "Português (Brasil)") : (e[k] || "");
    if (val === antes) return;
    if (k === "titulo" && !val) { mudar("titulo", e.titulo || ""); avisar("O tema não pode ficar vazio.", "erro"); return; }
    setOcupado(k);
    try { await configurar(id, { [k]: val }); avisar("Salvo no projeto."); await recarregar(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  }

  async function escolherTipo(t) {
    setOcupado("tipo");
    try { await configurar(id, { tipo_video: t }); avisar("Material e câmera no padrão do tipo. Dá para mudar cada um."); await recarregar(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  }

  async function escolherAuto(lig) {
    if (lig === !!p.automatico) return;
    setOcupado("auto");
    try {
      const r = await mudarAutomatico(id, lig);
      avisar(lig ? (r.seguiu ? "100% automático: a produção seguiu sozinha." : "100% automático: vale a partir da próxima parada.")
        : "Passo a passo: para no roteiro, em cada bloco e antes da montagem.");
      await recarregar();
      if (fila && fila.recarregar) fila.recarregar();
    } catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  }

  const n = refsCheias(e).length, estilo = (e.motion || {}).estilo;
  const cerebro = config && config.dados && config.dados.inteligencia && config.dados.inteligencia.selo && config.dados.inteligencia.selo.curto;
  const linhas = [["Formato", "16:9 · Longo"], ["Jeito", p.automatico ? "100% automático" : "Passo a passo"],
    ["Tipo", (TIPOS.find(t => t[0] === e.tipo_video) || [])[1] || "não escolhido"], ["Idioma", e.idioma || "Português (Brasil)"],
    ["Canal", e.canal || "nenhum"], ["Referências", e.sem_referencias ? "Sem referências" : n ? `${n} de 3` : "Nenhuma ainda"],
    ["Tamanho", e.chars_alvo ? `${fmt(e.chars_alvo)} caracteres` : "ainda não escolhido"],
    ["Duração", e.chars_alvo ? `~${minutos(e.chars_alvo, p)} min (estimativa)` : "—"], ["Estrutura", estruturaDe(e)],
    ["Estilo", e.animado ? "Vídeo 100% animado" : estilo ? nomes[estilo] || "escolhido" : "ainda não escolhido"], ["Capa", e.texto_capa ? `“${e.texto_capa}”` : "a IA escolhe"],
    ["IA de texto", cerebro || "ainda não disponível"]];

  return (
    <Projeto p={p} id={id} etapa="ideia" recarregar={recarregar}>
      {erro && (
        <div className="proj-aviso erro" role="alert">
          <p>Não deu para reler o projeto: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
        </div>
      )}
      <div className="plano">
        <motion.div className="secoes" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
          <motion.h2 variants={ITEM} className="grupo-cab"><span className="grupo-num">1</span>A ideia</motion.h2>
          <motion.section variants={ITEM} className="cartao" aria-labelledby="t-ideia">
            <CamposIdeia v={vals} mudar={mudar} sair={sair} canais={canaisDe(config && config.dados, e.canal)} canaisErro={config && config.erro}
              aoTentarCanais={() => config && config.recarregar && config.recarregar()}
              tipo={e.tipo_video || ""} aoTipo={escolherTipo} ocupado={ocupado} pedido={pedido}
              nota="Cada linha grava sozinha quando você sai dela." />
          </motion.section>
          <FormatoJeito auto={!!p.automatico} aoAuto={escolherAuto} ocupado={ocupado === "auto"} />
        </motion.div>

        <ResumoPlano nome={e.titulo || "Novo vídeo"} estado={frase(p)} linhas={linhas}>
          <p className="resumo-nota">Você tem roteiro de referência?</p>
          <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/referencia")}>Sim, quero anexar</a>
          <a className="bt bt-pequeno bt-largo" href={hrefDe("/p/" + U(id) + "/tamanho")}>Não</a>
        </ResumoPlano>
      </div>
    </Projeto>
  );
}

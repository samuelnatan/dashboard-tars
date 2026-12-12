// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { U, useProjeto } from "../../projeto.js";
import { hrefDe } from "../../rota.js";
import Projeto from "../../casco/Projeto.jsx";
import { PainelConversa } from "../conversa/ConversaProjeto.jsx";
import Editor from "./Editor.jsx";
import "../../estilo/linha.css";

// quando o editor abre, a tela desce até ele (o topo do projeto continua lá em cima, a uma rolada)
const rolarAteEditor = () => { const el = document.querySelector(".lt-estudio"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" }); };

// tela de edição do vídeo (/p/:id/linha): conversa do vídeo à esquerda; vídeo, propriedades e linha do tempo à direita
export default function Linha({ params, fila, config, ir }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  if (!p) {
    return (
      <div className="novo-col proj-col lt-tela">
        {erro ? (
          <div className="proj-aviso erro proj-erro" role="alert">
            <p>Não consegui abrir o projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
          </div>
        ) : <p className="texto-p" role="status">Abrindo o projeto…</p>}
      </div>
    );
  }
  if ((p.entrada || {}).animado) {  // gravado direto das cenas em código: não há trilhas para editar
    return (
      <Projeto p={p} id={id} etapa="linha" recarregar={recarregar}>
        <p className="texto-p">O vídeo 100% animado não tem linha do tempo: ele é gravado direto das cenas em código.{" "}
          <a className="link-p" href={hrefDe("/p/" + U(id) + "/entrega")}>Ver o vídeo na Entrega</a></p>
      </Projeto>
    );
  }
  const aoMudarProducao = () => { recarregar(); if (fila && fila.recarregar) fila.recarregar(); };
  return (
    <Projeto p={p} id={id} etapa="linha" recarregar={recarregar}>
      <div className="lt-estudio">
        <PainelConversa lado data-fn="li_conversa_lado" id={id} config={config} ir={ir} aoProduziu={aoMudarProducao} />
        <Editor id={id} aoMudarProducao={aoMudarProducao} aoAbrir={rolarAteEditor} />
      </div>
    </Projeto>
  );
}

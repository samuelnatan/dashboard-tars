// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { RefreshCw } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { useProjeto } from "../../projeto.js";
import Miolo from "./Miolo.jsx";
import "../../estilo/audio.css";

// a moldura não tem a etapa "audio" na trilha: a Voz fica marcada e o miolo diz onde a pessoa está
export default function Audio({ params, config }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  if (!p) {
    if (!erro) return <div className="novo-col"><p className="texto-p" role="status">Carregando o projeto…</p></div>;
    return (
      <div className="novo-col proj-erro" role="alert">
        <p>Não deu para abrir o projeto: {erro}</p>
        <button type="button" className="bt" onClick={recarregar}><RefreshCw className="ico ico-p" />Tentar de novo</button>
      </div>
    );
  }
  return (
    <Projeto p={p} id={id} etapa="voz" recarregar={recarregar}>
      <Miolo key={id} p={p} id={id} config={config} />
    </Projeto>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { TriangleAlert as AlertTriangle } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";

// abre o projeto e põe o miolo da etapa dentro da moldura; erro ao carregar aparece com "Tentar de novo"
export default function PlanoCarga({ id, etapa, proj, children }) {
  const { p, erro, recarregar } = proj;
  if (!p) {
    if (!erro) return <p className="texto-p pp-carregando" role="status">Carregando o projeto…</p>;
    return (
      <div className="pp-erro" role="alert">
        <AlertTriangle className="ico ico-p" />
        <div>
          <p>Não consegui abrir o projeto: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  return (
    <Projeto p={p} id={id} etapa={etapa} recarregar={recarregar}>
      {erro && (
        <div className="pp-erro" role="alert">
          <AlertTriangle className="ico ico-p" />
          <div>
            <p>Não consegui atualizar o projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
          </div>
        </div>
      )}
      {children(p)}
    </Projeto>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Film, RefreshCw } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { hrefDe } from "../../rota.js";
import { U, useProjeto } from "../../projeto.js";
import { lerExportacao, useCarga } from "./dadosEntrega.js";
import EntregaPlayer from "./EntregaPlayer.jsx";
import EntregaAcoes from "./EntregaAcoes.jsx";
import EntregaRevisar from "./EntregaRevisar.jsx";
import EntregaLado from "./EntregaLado.jsx";
import EntregaLicoes from "./EntregaLicoes.jsx";
import "../../estilo/projeto-entrega.css";

// etapa 9 do vídeo longo: o vídeo pronto, a exportação, a revisão e o que vai para publicar
export default function Entrega({ params, fila, ir }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const [marcas, setMarcas] = useState([]);
  const lerExp = useCallback(() => lerExportacao(id), [id]);
  const exp = useCarga(lerExp);
  const { recarregar: lerExpDeNovo } = exp;
  const exportando = !!(exp.dados && exp.dados.tarefa && exp.dados.tarefa.estado === "rodando");
  useEffect(() => {
    if (!exportando) return undefined;
    // acompanha só a exportação em andamento
    const t = setInterval(() => { if (!document.hidden) lerExpDeNovo(); }, 2500);
    return () => clearInterval(t);
  }, [exportando, lerExpDeNovo]);
  const atualizar = useCallback(() => { recarregar(); if (fila && fila.recarregar) fila.recarregar(); }, [recarregar, fila]);

  if (!p) {
    return (
      <div className="novo-col proj-col">
        {erro ? (
          <div className="en-erro" role="alert">
            <AlertTriangle className="ico ico-p" />
            <p>Não deu para abrir este projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}><RefreshCw className="ico ico-p" />Tentar de novo</button>
          </div>
        ) : <p className="texto-p" role="status">Abrindo a entrega…</p>}
      </div>
    );
  }

  return (
    <Projeto p={p} id={id} etapa="entrega" recarregar={recarregar}>
      {erro && <div className="en-erro en-erro-topo" role="alert"><p>Não deu para atualizar o projeto: {erro}</p>
        <button type="button" className="bt bt-pequeno" onClick={recarregar}><RefreshCw className="ico ico-p" />Tentar de novo</button></div>}
      <div className="en-grade">
        <div className="en-coluna">
          <EntregaPlayer p={p} id={id} marcas={marcas} />
          {p.video && !(p.entrada || {}).animado && (
            // a edição precisa de largura (conversa, vídeo e linha do tempo): botão grande para a tela dela
            <a className="bt bt-principal en-editar" href={hrefDe("/p/" + U(id) + "/linha")} data-fn="en_linha_do_tempo"
              title="Abre a tela de edição: a conversa com a Motor MORPH à esquerda, o vídeo à direita e a linha do tempo embaixo">
              <Film className="ico ico-p" />Editar este vídeo na linha do tempo</a>
          )}
          <EntregaAcoes p={p} id={id} exp={exp} atualizar={atualizar} ir={ir} />
          <EntregaRevisar p={p} id={id} atualizar={atualizar} aoMarcas={setMarcas} />
        </div>
        <div className="en-coluna">
          <EntregaLado p={p} id={id} />
        </div>
      </div>
      <EntregaLicoes />
    </Projeto>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Abas from "./Abas.jsx";
import SeletorCanal from "./SeletorCanal.jsx";

// topo comum das telas do Oráculo: título, seletor de canal, ações da tela, abas e o estado de carregar
export default function OraculoTopo({ atual, titulo, subtitulo, oraculo, comTodos = false, children }) {
  const [tentando, setTentando] = useState(false);
  const tentar = async () => {
    setTentando(true);
    await oraculo.recarregar();
    setTentando(false);
  };
  return (
    <>
      <header className="topo-tela">
        <div>
          <h1 className="titulo-cursivo" data-fn="oraculo_dentro_do_motor_morph">{titulo}</h1>
          {subtitulo && <p className="subtitulo or-subtitulo">{subtitulo}</p>}
        </div>
        <div className="fila">
          {oraculo.canais.length > 0 && (
            <SeletorCanal canais={oraculo.canais} canal={oraculo.canal} aoEscolher={oraculo.escolher} comTodos={comTodos} />
          )}
          {children}
        </div>
      </header>

      <Abas atual={atual} />

      {oraculo.erro && (
        <div className="cartao compacto oc-erro" role="alert">
          <p>Não consegui abrir os dados do Oráculo: {oraculo.erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={tentar} disabled={tentando}>
            {tentando ? "Tentando…" : "Tentar de novo"}
          </button>
        </div>
      )}
      {oraculo.carregando && <p className="texto-p oc-carregando" role="status">Carregando…</p>}
    </>
  );
}

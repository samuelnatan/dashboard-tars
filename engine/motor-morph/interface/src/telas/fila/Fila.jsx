// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { useAvisar } from "../../casco/avisos.jsx";
import { Erro } from "./comuns.jsx";
import { FilaPlaca, Mimico, PlacaCartao } from "./FilaPlaca.jsx";
import Pendencias from "./Pendencias.jsx";
import { Historico, Regras } from "./Regras.jsx";
import { AbasFila, Topo } from "./Topo.jsx";
import { lerEstado } from "./dados.js";
import "../../estilo/fila.css";

const SUB = "Uma tarefa pesada por vez na placa de vídeo. O que deu errado aparece aqui, nunca escondido.";

export default function Fila({ fila }) {
  const avisar = useAvisar();
  const [versao, setVersao] = useState(0);
  const d = fila && fila.dados;
  const est = lerEstado(d);
  const depois = msg => { avisar(msg); if (fila) fila.recarregar(); setVersao(v => v + 1); };
  const falhou = e => avisar(e.message || String(e), "erro");
  return (
    <div className="conteudo fl-tela">
      <Topo titulo="Fila e pendências" sub={SUB} />
      <AbasFila atual="fila" esperando={est.esperando} />
      {fila && fila.erro && <Erro texto="Não deu para ler a fila" msg={fila.erro} aoTentar={fila.recarregar} />}
      {!d ? (
        !(fila && fila.erro) && <p className="texto-p" role="status">Lendo a fila…</p>
      ) : (
        <>
          <PlacaCartao g={est.g} />
          <FilaPlaca f={est.f} g={est.g} projetos={est.projetos} depois={depois} falhou={falhou} />
          <Pendencias projetos={est.projetos} esperando={est.esperando} versao={versao} depois={depois} falhou={falhou} />
          <Mimico lista={est.f.mimico || []} depois={depois} falhou={falhou} />
          <Regras vozlab={est.vozlab} />
          <Historico />
        </>
      )}
    </div>
  );
}

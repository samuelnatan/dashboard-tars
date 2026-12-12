// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Lightbulb } from "lucide-react";
import { Breve } from "./EntregaPecas.jsx";

// lições da produção ainda não existem no servidor: o lugar fica marcado
export default function EntregaLicoes() {
  return (
    <section className="cartao en-licoes" aria-labelledby="en-t-licoes" data-fn="auto_licoes_da_producao">
      <div className="cartao-cab en-cab-quebra">
        <div className="en-cab-texto">
          <p className="rotulo">Lições deste vídeo</p>
          <h2 className="titulo-secao" id="en-t-licoes">O que a Motor MORPH aprendeu neste vídeo</h2>
          <p className="texto-p">Quando existir, ela olha o que você trocou e refez e propõe regras que já valem para os próximos vídeos deste estilo.</p>
        </div>
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">O que a Motor MORPH aprendeu <Breve /></button>
      </div>
      <div className="vazio en-vazio">
        <div className="vazio-ico"><Lightbulb className="ico" /></div>
        <h3>Ainda não disponível</h3>
        <p>As lições da produção ainda não existem no MOTOR MORPH. Por enquanto, diga o que mudar na conversa com a Motor MORPH.</p>
      </div>
    </section>
  );
}

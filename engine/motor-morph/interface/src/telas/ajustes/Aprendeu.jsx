// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { BookOpen, Info } from "lucide-react";
import { Breve, Cab, Entra } from "./pecas.jsx";
import { hrefDe } from "../../rota.js";

const ETAPAS = ["Todas", "Roteiro", "Voz", "Produção", "Entrega", "Regras do produto"];

export default function Aprendeu() {
  return (
    <>
      <Cab id="aj-t-aprendeu" titulo="O que a Motor MORPH aprendeu" selo={<Breve />}
        desc="Regras que ela tira dos seus comentários e das suas mudanças. Edite ou desfaça." />
      {/* as regras que o servidor já guarda (ensinar e desfazer) ficam na tela própria */}
      <p><a className="bt bt-principal" href={hrefDe("/aprendeu")}><BookOpen className="ico ico-p" aria-hidden="true" />Abrir O que a Motor MORPH aprendeu</a></p>
      <Entra i={0} className="cartao em-breve" aria-disabled="true" data-fn="motor_morph_aprendeu">
        <div className="cartao-cab">
          <span className="rotulo">Regras</span>
          <Breve />
        </div>
        <div className="chips aj-chips-filtro" role="group" aria-label="Filtrar por etapa">
          {ETAPAS.map(n => <button key={n} type="button" className="chip" disabled>{n}</button>)}
        </div>
        <div className="vazio">
          <span className="vazio-ico"><BookOpen className="ico" aria-hidden="true" /></span>
          <h3>Ainda não disponível</h3>
          <p>Ver, ensinar e desfazer regras já funciona na tela O que a Motor MORPH aprendeu (botão acima). O que falta chegar aqui: editar uma regra e ligar ou desligar cada uma.</p>
        </div>
        <p className="aj-aviso"><Info className="ico ico-p" aria-hidden="true" /><span>Regra que se repete vira guia da etapa.</span></p>
      </Entra>
    </>
  );
}

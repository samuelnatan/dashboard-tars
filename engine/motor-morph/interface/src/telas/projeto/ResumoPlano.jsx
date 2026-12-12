// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Zap } from "lucide-react";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";

// coluna da direita: o plano como está agora (só o que o servidor ou a pessoa disse) e as ações da etapa
export default function ResumoPlano({ nome, estado, linhas, children }) {
  return (
    <aside className="resumo" aria-label="Resumo do plano">
      <div className="cartao">
        <span className="rotulo">Resumo do plano</span>
        <p className="resumo-nome reticencias" title={nome}>{nome}</p>
        <p className="resumo-rascunho"><span className="ponto lilas" />{estado}</p>
        <dl className="resumo-lista">
          {linhas.map(([dt, dd]) => <div key={dt}><dt>{dt}</dt><dd title={dd}>{dd}</dd></div>)}
        </dl>
        {children}
      </div>
      <div className="cartao compacto turbo-cartao">
        <span className="selo selo-turbo">⚡ MOTOR MORPH TURBO</span>
        <p>Planeja, constrói e confere o vídeo inteiro de uma vez.</p>
        {/* versão sem o Turbo: abre a vitrine dele (App.jsx) em vez de prometer que ele chega aqui */}
        {estaFora("turbo") ? (
          <a href={hrefDe("/turbo")} className="bt bt-pequeno" title="Turbo: em breve na versão Pro.">
            <Zap className="ico ico-p" />Conhecer o Turbo<span className="selo selo-breve">em breve na Pro</span>
          </a>
        ) : (
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">
            <Zap className="ico ico-p" />Conhecer o Turbo<span className="selo selo-breve">em breve</span>
          </button>
        )}
      </div>
    </aside>
  );
}

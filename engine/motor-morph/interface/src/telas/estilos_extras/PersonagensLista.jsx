// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ArrowRight, Plus } from "lucide-react";

// faixa da lista de personagens: o servidor ainda não guarda personagem 3D, então a lista mostra só o caminho para criar
export default function PersonagensLista({ mostrarAbrir, aoAbrir }) {
  return (
    <section className="cartao ek-faixa-personagens" aria-label="Personagens 3D">
      <div className="cartao-cab">
        <div className="fila ek-fila-curta">
          <h2 className="titulo-secao">Personagens 3D</h2>
          <span className="texto-p">Nenhum personagem ainda</span>
        </div>
        {mostrarAbrir && (
          <button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoAbrir}>
            Abrir a aba<ArrowRight className="ico ico-p" />
          </button>
        )}
      </div>
      <div className="ek-personagens">
        <button type="button" className="ek-personagem ek-novo" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
          <span className="ek-palco"><span className="ek-nova-ico"><Plus className="ico" /></span></span>
          <span className="ek-personagem-nome">+ Personagem</span>
          <span className="ek-personagem-meta">De 3 fotos ou um desenho</span>
          <span className="selo selo-breve">em breve</span>
        </button>
        <p className="texto-p ek-vazio-texto">Os personagens que você criar aparecem aqui, com as poses de cada um. A criação de personagens 3D ainda está sendo construída.</p>
      </div>
    </section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Plus, Sparkles, User } from "lucide-react";
import { PARTES } from "./dados.js";

// mapa de Personagens 3D: ainda não há personagem no servidor, então refinar e criar ficam desligados
export default function PersonagensAba() {
  return (
    <>
      <p className="texto-p ek-nota">Personagens para os estilos de animação 3D. Não são o personagem explicativo dos Shorts nem os personagens das imagens do vídeo longo.</p>
      <div className="ek-corpo">
        <section className="cartao ek-refinar-cartao" aria-label="Refinar personagem">
          <div className="cartao-cab">
            <h2 className="titulo-secao">Refinar personagem</h2>
            <span className="selo selo-breve">em breve</span>
          </div>
          <div className="ek-refinar">
            <span className="ek-palco" aria-hidden="true"><User className="ek-palco-ico" /></span>
            <div className="ek-refinar-campos">
              <p className="texto-p">Nenhum personagem para refinar ainda. Quando a criação existir, escolha um na lista abaixo.</p>
              <label className="rotulo" htmlFor="ek-refinar-pedido">O que mudar</label>
              <textarea className="campo" id="ek-refinar-pedido" disabled placeholder="ex.: cabelo mais curto, casaco azul-escuro, sorriso mais leve" />
              <div className="chips ek-chips" role="group" aria-label="Partes para refinar" data-fn="turbo_personagens_3d">
                {PARTES.map(p => <button key={p} type="button" className="chip" disabled aria-disabled="true">{p}</button>)}
              </div>
              <div className="fila">
                <button type="button" className="bt bt-fantasma" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
                  <Plus className="ico" />Nova pose<span className="selo selo-breve">em breve</span>
                </button>
                <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
                  <Sparkles className="ico" />Refinar<span className="selo selo-breve">em breve</span>
                </button>
              </div>
              <p className="texto-p">Vai rodar na sua placa · ~3 min, estimativa. A gravação das cenas 3D é feita pelo navegador.</p>
            </div>
          </div>
        </section>

        <aside className="cartao ek-novo-personagem" aria-label="Novo personagem">
          <div className="cartao-cab"><h2 className="titulo-secao">+ Personagem</h2></div>
          <div className="ek-soltar ek-soltar-curto">
            <span className="ek-nova-ico"><User className="ico" /></span>
            <strong>3 fotos ou um desenho</strong>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
              Escolher os arquivos<span className="selo selo-breve">em breve</span>
            </button>
          </div>
          <label className="rotulo" htmlFor="ek-nome-personagem">Nome</label>
          <input className="campo ek-nome" id="ek-nome-personagem" disabled placeholder="ex.: Vovó Iracema" />
          <button type="button" className="bt ek-largura" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
            Criar personagem<span className="selo selo-breve">em breve</span>
          </button>
        </aside>
      </div>
    </>
  );
}

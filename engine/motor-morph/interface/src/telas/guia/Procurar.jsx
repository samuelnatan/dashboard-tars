// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Brain, Check, Mic, Search, Video } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { normal } from "./dados.js";

// as ações dependem de um projeto aberto: aqui ficam no lugar, desligadas
const ACOES = [["Mudar para aprovar automaticamente", Check], ["Trocar a IA de texto", Brain], ["Trocar a voz", Mic], ["Aprovar o bloco", Check]];

export default function Procurar({ capitulos, aoFechar, aoIr }) {
  const [busca, setBusca] = useState("");
  const q = normal(busca.trim());
  const bate = t => !q || normal(t).includes(q);
  const caps = capitulos.filter(c => bate(c.titulo + " " + c.meta));
  const acoes = ACOES.filter(([t]) => bate(t));
  return (
    <Janela titulo="Procurar tudo" aoFechar={aoFechar} pe={<button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoFechar}>Fechar</button>}>
      <div className="gu-procurar">
        <label className="gu-busca" htmlFor="gu-procurar-campo">
          <Search className="ico" />
          <input id="gu-procurar-campo" type="search" value={busca} onChange={e => setBusca(e.target.value)}
            placeholder="Procurar capítulos do guia e ações" autoComplete="off" aria-label="Procurar tudo" />
          <kbd>Esc</kbd>
        </label>

        {caps.length > 0 && (
          <div className="gu-p-grupo">
            <span className="rotulo">Capítulos do guia</span>
            <div className="linhas">
              {caps.map(c => {
                const Ico = c.ico;
                return (
                  <button type="button" className="linha gu-p-item" key={c.id} onClick={() => aoIr(c.id)}>
                    <Ico className="ico" />
                    <span className="linha-texto"><span className="linha-titulo">{c.titulo}</span><span className="linha-meta">{c.meta}</span></span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {acoes.length > 0 && (
          <div className="gu-p-grupo">
            <span className="rotulo">Ações</span>
            <div className="linhas">
              {acoes.map(([t, Ico]) => (
                <button type="button" className="linha gu-p-item" key={t} disabled aria-disabled="true">
                  <Ico className="ico" />
                  <span className="linha-texto"><span className="linha-titulo">{t}</span></span>
                  <span className="selo selo-breve">em breve</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="gu-p-grupo">
          <span className="rotulo">Projetos e estilos</span>
          <div className="linhas">
            <button type="button" className="linha gu-p-item" disabled aria-disabled="true">
              <Video className="ico" />
              <span className="linha-texto"><span className="linha-titulo">Procurar nos seus projetos, blocos, estilos e vozes</span></span>
              <span className="selo selo-breve">em breve</span>
            </button>
          </div>
        </div>

        {!caps.length && !acoes.length && <p className="texto-p" role="status">Nada encontrado com “{busca.trim()}”. Tente outra palavra.</p>}
      </div>
    </Janela>
  );
}

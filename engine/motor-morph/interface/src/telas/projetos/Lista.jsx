// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Plus, Video } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Linha from "./Linha.jsx";
import { pastaDe } from "./dados.js";

const PASSO = 30;

export default function Lista({ todos, lista, pastas, aoLimpar, acoes }) {
  const [limite, setLimite] = useState(PASSO);

  if (!todos.length) return (
    <div className="vazio" data-fn="barra_projetos">
      <span className="vazio-ico"><Video className="ico" /></span>
      <h3>Nenhum vídeo ainda</h3>
      <p>Comece um vídeo pelo botão Novo vídeo, lá em cima. Ele aparece aqui com o estado de cada etapa.</p>
      <a className="bt bt-principal" href={hrefDe("/novo/longo")}><Plus className="ico" />Novo vídeo longo</a>
    </div>
  );

  const mostrados = lista.slice(0, limite);
  return (
    <section className="cartao lista" aria-label="Lista de vídeos" data-fn="barra_projetos">
      <div className="lista-cab" aria-hidden="true">
        <span className="rotulo">Vídeo</span>
        <span className="rotulo">Estado</span>
        <span className="rotulo">Atualizado</span>
        <span />
      </div>
      {lista.length ? (
        <ul className="linhas">
          {mostrados.map((p, i) => <Linha key={p.nome} p={p} i={i} pasta={pastaDe(p, pastas || [])} acoes={acoes} />)}
        </ul>
      ) : (
        <div className="lista-vazia">
          <p className="texto-2">Nenhum vídeo com estes filtros.</p>
          <button type="button" className="bt bt-pequeno" onClick={aoLimpar}>Limpar filtros</button>
        </div>
      )}
      <div className="lista-pe">
        <span className="texto-p" role="status">Mostrando {mostrados.length} de {lista.length}</span>
        {lista.length > limite && <button type="button" className="bt bt-pequeno" onClick={() => setLimite(l => l + PASSO)}>Mostrar mais</button>}
      </div>
    </section>
  );
}

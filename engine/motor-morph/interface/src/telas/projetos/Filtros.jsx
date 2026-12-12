// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Folder, ListFilter, Search, Tv, Video, X } from "lucide-react";
import Escolha from "./Escolha.jsx";
import { ESTADOS, FORMATOS, SEM_PASTA, fora } from "./dados.js";

export default function Filtros({ filtro, pastas, aoMudar }) {
  const ativo = filtro.texto || filtro.estado || filtro.formato || filtro.pasta;
  const opPastas = [["", "Todas"], [SEM_PASTA, "Sem pasta"], ...(pastas || []).map(n => [n, n])];
  const formatos = fora("shorts") ? FORMATOS.filter(([v]) => v !== "short") : FORMATOS;
  return (
    <div className="filtros" role="toolbar" aria-label="Filtros">
      <label className="procurar">
        <Search className="ico" />
        <input type="search" value={filtro.texto} onChange={ev => aoMudar({ texto: ev.target.value })}
          placeholder="Procurar pelo nome do vídeo" aria-label="Procurar nos vídeos" autoComplete="off" />
      </label>
      <div className="chips">
        <span className="fila em-breve" aria-disabled="true">
          <button type="button" className="chip" disabled><Tv className="ico" />Canal</button>
          <span className="selo selo-breve">em breve</span>
        </span>
        <Escolha id="estado" icone={ListFilter} rotulo="Estado" valor={filtro.estado} opcoes={ESTADOS} aoMudar={v => aoMudar({ estado: v })} />
        <Escolha id="formato" icone={Video} rotulo="Formato" valor={filtro.formato} opcoes={formatos} aoMudar={v => aoMudar({ formato: v })} />
        <Escolha id="pasta" icone={Folder} rotulo="Pasta" valor={filtro.pasta} opcoes={opPastas} aoMudar={v => aoMudar({ pasta: v })} />
        {ativo && (
          <button type="button" className="chip chip-limpar" onClick={() => aoMudar({ texto: "", estado: "", formato: "", pasta: "" })}>
            <X className="ico" />Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}

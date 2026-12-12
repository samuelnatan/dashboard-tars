// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { CalendarDays, ListOrdered, Plus } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Breve from "./Breve.jsx";
import { dataLonga, hojeLocal } from "./comum.js";

// a Secretária (lembretes do dia) ainda não existe: fica no lugar, desligada
export default function Secretaria() {
  return (
    <section className="cartao or-sec" aria-label="Secretária">
      <div className="cartao-cab">
        <div>
          <h2 className="titulo-cursivo or-sec-titulo">Secretária</h2>
          <p className="texto-p">{dataLonga(hojeLocal())} · só organização</p>
        </div>
        <CalendarDays className="ico ico-p texto-2" aria-hidden="true" />
      </div>
      <p className="texto-p or-pendente">
        Os lembretes do dia (revisar o roteiro, escolher a miniatura, postar) ainda não estão disponíveis.
        <span className="selo selo-breve">em breve</span>
      </p>
      <div className="fila or-sec-acoes">
        <Breve className="bt bt-fantasma bt-pequeno"><Plus className="ico ico-p" />Novo lembrete</Breve>
        <Breve className="bt bt-fantasma bt-pequeno"><ListOrdered className="ico ico-p" />Fila e pendências</Breve>
      </div>
      <div className="or-sec-pe">
        <a className="texto-p" href={hrefDe("/oraculo/calendario")}>Abrir a agenda</a>
      </div>
    </section>
  );
}

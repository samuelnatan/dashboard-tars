// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { CalendarDays } from "lucide-react";
import Breve from "./Breve.jsx";
import { dataCurta } from "./acoes.js";

// números do mês e os atrasados para remarcar; os lembretes da Secretária continuam em breve
export default function CalResumo({ doMes, atrasados, mostrarCanal, aoEditar }) {
  const publicados = doMes.filter(i => i.post.status === "published").length;
  const numeros = [[doMes.length, "no mês", false], [publicados, "publicados", false], [atrasados.length, "atrasados", true]];
  return (
    <aside className="cartao compacto or-sec-resumo" aria-label="Resumo do mês">
      <div className="cartao-cab">
        <span className="rotulo">Resumo do mês</span>
        <CalendarDays className="ico ico-p texto-2" aria-hidden="true" />
      </div>
      <div className="or-numeros">
        {numeros.map(([n, t, atraso]) => (
          <div key={t} className={atraso ? "or-numero or-atraso" : "or-numero"}>
            <strong className="oc-num">{n}</strong><span>{t}</span>
          </div>
        ))}
      </div>
      {atrasados.length ? (
        <ul>
          {atrasados.slice(0, 6).map(i => {
            const texto = (mostrarCanal ? i.canal.name + ": " : "") + i.post.title + " · " + dataCurta(i.post.date);
            return (
              <li key={i.post.id} className="lembrete">
                <span className="ponto atraso" aria-hidden="true" />
                <span className="reticencias" title={texto}>{texto}</span>
                <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_atrasado"
                  onClick={() => aoEditar(i)} aria-label={"Remarcar " + i.post.title}>
                  Remarcar
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="texto-p">Nenhum conteúdo atrasado.</p>
      )}
      {atrasados.length > 6 && <p className="texto-p">E mais {atrasados.length - 6} na grade, em destaque.</p>}
      <p className="texto-p or-pendente">Os lembretes da Secretária ainda não estão disponíveis.<span className="selo selo-breve">em breve</span></p>
      <div className="or-sec-pe">
        <Breve className="bt bt-fantasma bt-pequeno">Abrir a Secretária</Breve>
      </div>
    </aside>
  );
}

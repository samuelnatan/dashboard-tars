// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import Etiqueta from "./Etiqueta.jsx";
import { dataLonga } from "./comum.js";
import { dateKey, monthDays } from "./nucleo.js";

const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

// grade do mês começando na segunda, como monthDays do Oráculo; cada dia recebe conteúdo arrastado
export default function CalGrade({ mes, porDia, mostrarCanal, arrastar, aoNovo, aoEditar }) {
  const hoje = dateKey(new Date());
  return (
    <div className="or-cal">
      <div className="or-cal-semana" aria-hidden="true">{SEMANA.map(s => <span key={s}>{s}</span>)}</div>
      <div className="or-cal-dias">
        {monthDays(mes).map(dia => {
          const data = dateKey(dia);
          const eHoje = data === hoje;
          const fds = dia.getDay() === 0 || dia.getDay() === 6;
          const classe = "or-cdia" + (fds ? " or-fds" : "") + (dia.getMonth() !== mes.getMonth() ? " or-fora" : "")
            + (eHoje ? " or-hoje" : "") + (arrastar.alvo === data ? " oc-alvo" : "");
          const longa = dataLonga(dia);
          return (
            <div key={data} className={classe} onDragOver={ev => arrastar.sobre(ev, data)}
              onDragLeave={ev => arrastar.sair(ev, data)} onDrop={ev => arrastar.soltar(ev, data)}>
              <div className="or-cdia-cab">
                <button type="button" className="or-cdia-num oc-dia-bt" onClick={() => aoNovo(data)}
                  aria-label={"Novo conteúdo em " + longa} title={"Novo conteúdo em " + longa} aria-current={eHoje ? "date" : undefined}>
                  {dia.getDate()}
                </button>
                {eHoje && <span className="or-cdia-marca">hoje</span>}
              </div>
              <div className="oc-dia-itens">
                {(porDia.get(data) || []).map(item => (
                  <Etiqueta key={item.post.id} item={item} mostrarCanal={mostrarCanal} arrastar={arrastar} aoEditar={aoEditar} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

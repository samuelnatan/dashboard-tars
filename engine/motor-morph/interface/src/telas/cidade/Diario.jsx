// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";
import PeFechar from "./PeFechar.jsx";
import { STATUS_AGENDA, dataCurta, nomeDaRua } from "./comum.js";
import { useFicha } from "./dados.js";

const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Lista({ titulo, itens, vazio, linha }) {
  return (
    <section>
      <h3>{titulo}</h3>
      {itens.length === 0 ? <p className="texto-p">{vazio}</p> : <ul>{itens.map((x, i) => <li key={i}>{linha(x)}</li>)}</ul>}
    </section>
  );
}

// "Semana": os 7 dias até o dia escolhido, já calculados pelo servidor (r.semana.texto); só regra, sem IA
function Semana({ dados, semana }) {
  return (
    <section>
      <h3>Semana</h3>
      {semana ? <p>{semana.texto}</p> : <p className="texto-p" role="status">Lendo a semana…</p>}
      <p>Esquecidos: {(dados.esquecidos || []).length}.</p>
    </section>
  );
}

// janela "Diário do dia" (GET /api/reinado/diario): só leitura
export default function Diario({ dados, aoFechar }) {
  const [dia, setDia] = useState(hoje());
  const { r, erro, carregando } = useFicha("diario", { dia });
  return (
    <Janela titulo="Diário do dia" aoFechar={aoFechar} pe={<PeFechar aoFechar={aoFechar} />}>
      <div className="ci-ficha" data-fn="ci_diario_dia">
        <div className="ci-linha">
          <label htmlFor="ci-dia" className="texto-p">Dia</label>
          <input id="ci-dia" type="date" className="campo" value={dia} max={hoje()} onChange={ev => ev.target.value && setDia(ev.target.value)} />
        </div>
        {carregando && <p className="texto-p" role="status">Lendo o diário…</p>}
        {erro && <p className="ci-faixa ci-faixa-aviso" role="alert">Não deu para ler o diário: {erro}</p>}
        {r && (
          <>
            <p>{r.resumo}</p>
            <Lista titulo="Vídeos criados" itens={r.criados || []} vazio="Nenhum vídeo criado neste dia." linha={x => `${x.titulo || x.video}${x.rua ? ` (${nomeDaRua(x.rua)})` : ""}`} />
            <Lista titulo="Vídeos concluídos" itens={r.concluidos || []} vazio="Nenhum vídeo concluído neste dia." linha={x => `${x.titulo || x.video}${x.rua ? ` (${nomeDaRua(x.rua)})` : ""}`} />
            <Lista titulo="Chamados novos" itens={r.chamados_novos || []} vazio="Nenhum chamado novo." linha={x => `${x.texto || "Chamado"}${x.rua ? ` (${nomeDaRua(x.rua)})` : ""}`} />
            <Lista titulo="Chamados fechados" itens={r.chamados_fechados || []} vazio="Nenhum chamado fechado." linha={x => `${x.texto || "Chamado"}${x.rua ? ` (${nomeDaRua(x.rua)})` : ""}, fechado em ${dataCurta(x.fechado_em)}`} />
            <Lista titulo="Agenda do Oráculo" itens={r.agenda || []} vazio="Nada marcado para este dia." linha={x => `${x.titulo}, ${nomeDaRua(x.rua)}${x.hora ? ", " + x.hora : ""} (${STATUS_AGENDA[x.status] || x.status})`} />
          </>
        )}
        <Semana dados={dados} semana={r && r.semana} />
      </div>
    </Janela>
  );
}

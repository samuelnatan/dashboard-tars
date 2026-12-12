// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink } from "lucide-react";
import { CASA_NOME, GRAVIDADE, nomeDaRua, PALAVRA_GRAVIDADE, dataCurta, hrefDoStudio } from "./comum.js";

// mais grave primeiro; dentro da mesma gravidade, o mais recente primeiro
const ordenar = lista => [...(lista || [])].sort((a, b) => (GRAVIDADE[a.gravidade] ?? 9) - (GRAVIDADE[b.gravidade] ?? 9) || String(b.desde).localeCompare(String(a.desde)));

function Chamado({ c }) {
  const href = hrefDoStudio(c.endereco);
  const onde = c.rua_nome ? nomeDaRua(c.rua_nome) : "Programa todo";
  return (
    <li className={`ci-chamado ci-grave-${c.gravidade}`}>
      <div className="ci-chamado-topo">
        <strong>{c.rotulo || "Chamado"}</strong>
        <span className="ci-etiqueta">Gravidade: {PALAVRA_GRAVIDADE[c.gravidade] || "não informada"}</span>
        {c.novo && <span className="ci-etiqueta ci-novo">Novo</span>}
      </div>
      <p className="texto-p">
        {onde}{c.video ? ` · Vídeo: ${c.video_titulo || c.video}` : ""}{c.casa ? ` · Casa: ${CASA_NOME[c.casa] || c.casa}` : ""}
      </p>
      {String(c.texto || "não informado").split("\n").map((l, i) => <p key={i} className={i ? "texto-p" : undefined}>{l}</p>)}
      <div className="ci-chamado-pe">
        <span className="texto-p">Desde {dataCurta(c.desde)}</span>
        {href && (
          <a className="bt bt-pequeno" href={href} aria-label={`Resolver no Studio: ${c.rotulo || "chamado"}, ${onde}`}>
            Resolver no Studio<ExternalLink className="ico ico-p" aria-hidden="true" />
          </a>
        )}
      </div>
    </li>
  );
}

// lista de chamados (a janela do botão "Chamados" e a seção da Lista usam esta mesma peça); esquecidos ficam recolhidos
export default function Chamados({ chamados, esquecidos }) {
  const abertos = ordenar(chamados);
  const velhos = ordenar(esquecidos);
  return (
    <div className="ci-chamados">
      {abertos.length === 0
        ? <p className="texto-p" role="status">Nenhum chamado aberto agora.</p>
        : <ul className="ci-lista-chamados">{abertos.map(c => <Chamado key={c.id} c={c} />)}</ul>}
      {velhos.length > 0 && (
        <details className="ci-esquecidos">
          <summary>Esquecidos: {velhos.length} (parados há mais de 7 dias, não entram na contagem)</summary>
          <ul className="ci-lista-chamados">{velhos.map(c => <Chamado key={c.id} c={c} />)}</ul>
        </details>
      )}
    </div>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Sinal from "./Sinais.jsx";
import Chamados from "./Chamados.jsx";
import { TirarOuApagar } from "./Placas.jsx";
import { MAX_VIDEOS_RUA, U, dataCurta, estimada, explicacao, hrefDoStudio, nomeDaRua, nomeDoBairro, palavraDoEstado, palavraDoVideo, porBairro, seloDaGuarda } from "./comum.js";

function Placa({ rua, aoGuardar }) {
  const p = rua.placa || {};
  const px = p.proximo;
  let proximo = "Agenda do Oráculo: não disponível";
  if (p.agenda || px) {
    proximo = px
      ? `Próximo conteúdo: ${px.titulo}, ${dataCurta(px.data)}${px.hora ? " " + px.hora : ""}${px.atrasado ? " (ATRASADO)" : ""} — ${px.video ? "vídeo " + px.video.rotulo : "sem vídeo ligado"}`
      : "Próximo conteúdo: sem data prevista";
  }
  return (
    <div className="ci-placa-texto">
      <p>Produzindo: {p.videos_produzindo ?? "não informado"} · Esperando você: {p.esperando_voce ?? "não informado"} · Algo errado: {p.algo_errado ?? "não informado"} · Prontos: {rua.placar?.prontos ?? "não informado"}</p>
      <p>{proximo}</p>
      {rua.origem === "oraculo" && (
        <a className="ci-link" href={hrefDe("/oraculo/ficha?canal=" + U(rua.id))}>Abrir no Oráculo<ExternalLink className="ico ico-p" aria-hidden="true" /></a>
      )}
      <TirarOuApagar rua={rua} aoGuardar={aoGuardar} />
    </div>
  );
}

function Casa({ c, rua, aoFicha }) {
  const href = hrefDoStudio(c.endereco);
  const quem = `${c.nome}, ${nomeDaRua(rua.nome)}`;
  return (
    <li className={`ci-casa ci-est-${c.estado}`}>
      <Sinal estado={c.estado} decorativo />
      <div className="ci-casa-texto">
        <p><strong>{c.nome}</strong> <span className="texto-p">({c.etapa_nome})</span> — <span className="ci-palavra">{palavraDoEstado(c.estado)}</span></p>
        {(c.estado === "trabalhando" || explicacao(c)) && <p className="texto-p">{c.estado === "trabalhando" ? "Faz agora: " : ""}{explicacao(c) || "não informado"}{estimada(c) ? " (estimado)" : ""}</p>}
      </div>
      {href
        ? <a className="bt bt-pequeno bt-fantasma" href={href} data-fn="ci_predio_abrir" aria-label={`Abrir no Studio: ${quem}`}>Abrir no Studio<ExternalLink className="ico ico-p" aria-hidden="true" /></a>
        : aoFicha
          ? <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => aoFicha(rua, c)} aria-label={`Ver a ficha da casa ${quem}`}>Ver a ficha</button>
          : <span className="texto-p">Sem vídeo ligado</span>}
    </li>
  );
}

function Rua({ rua, aoFicha, aoGuardar }) {
  const id = "ci-rua-" + String(rua.id).replace(/[^\w-]/g, "_");
  return (
    <section className="ci-rua" aria-labelledby={id}>
      <h4 id={id}>{nomeDaRua(rua.nome)}</h4>
      <p className="ci-etiquetas">
        {rua.fase === "paused" && <span className="ci-etiqueta">Em pausa</span>}
        {rua.sem_registro && <span className="ci-etiqueta">Só existe nos vídeos</span>}
        {rua.orfa && <span className="ci-etiqueta">Rua órfã: o canal não existe mais no Oráculo</span>}
      </p>
      <Placa rua={rua} aoGuardar={aoGuardar} />
      <ul className="ci-casas" aria-label={`Estado da casa, ${nomeDaRua(rua.nome)}`}>
        {(rua.casas || []).map(c => <Casa key={c.casa} c={c} rua={rua} aoFicha={aoFicha} />)}
      </ul>
      {(rua.praca || []).length > 0 && (
        <p className="texto-p">Na praça (etapas sem casa): {rua.praca.map(p => `${p.titulo} (${p.etapa})`).join(", ")}</p>
      )}
      {(rua.videos || []).length > 0 && (
        <details className="ci-videos">
          <summary>Vídeos da rua: {rua.videos.length}{rua.videos.length >= MAX_VIDEOS_RUA ? " (os mais recentes; pode haver mais)" : ""}</summary>
          <ul>{rua.videos.map(v => (
            <li key={v.id}>
              <a href={hrefDe("/p/" + U(v.id))}>{v.titulo || v.id}</a>
              {": "}{palavraDoVideo(v.estado)}{v.subestado ? ` (${v.subestado})` : ""}{v.marca === "morreu_no_meio" ? ", parou no meio" : ""}
              {typeof v.progresso === "number" ? `, ${Math.round(v.progresso * 100)}%` : ""}
              <span data-fn="ci_selo_guarda"> · Guarda: {seloDaGuarda(v.guarda)}</span>
            </li>
          ))}</ul>
        </details>
      )}
    </section>
  );
}

function Avulsos({ a }) {
  if (!a) return null;
  return (
    <section className="ci-rua" id="ci-avulsos" aria-labelledby="ci-avulsos-t">
      <h3 id="ci-avulsos-t">Avulsos: vídeos sem canal</h3>
      <p className="texto-p">Mostrando {a.mostrados ?? (a.videos || []).length} de {a.total ?? (a.videos || []).length}.</p>
      <ul className="ci-avulsos">{(a.videos || []).map(v => (
        <li key={v.id}><a href={hrefDe("/p/" + U(v.id))}>{v.titulo || v.id}</a>: {palavraDoVideo(v.estado)}{v.subestado ? ` (${v.subestado})` : ""}</li>
      ))}</ul>
    </section>
  );
}

// "Lista do Reinado": o equivalente completo do mapa, só em texto. aoFicha (opcional) abre a ficha da casa sem vídeo.
export default function Lista({ dados, aoFicha, aoGuardar }) {
  const grupos = porBairro(dados.ruas);
  const comBairro = grupos.some(g => g.bairro);
  const velho = dados.mapa && dados.mapa.desatualizado;
  return (
    <div className="ci-lista" data-fn="ci_lista_lateral">
      <h2 className="ci-h2">Lista do Reinado</h2>
      {velho && <p className="ci-faixa" role="status">O mapa ficou velho (mudaram as ruas ou o programa foi atualizado): desenhe de novo. Esta lista já está em dia.</p>}
      {grupos.map(g => (
        <section key={g.titulo} className="ci-bairro" aria-label={comBairro ? (g.bairro ? nomeDoBairro(g.bairro) : "Sem bairro") : "Ruas"}>
          {comBairro && <h3>{g.bairro ? nomeDoBairro(g.bairro) : "Sem bairro"}</h3>}
          {g.ruas.map(r => <Rua key={r.id} rua={r} aoFicha={aoFicha} aoGuardar={aoGuardar} />)}
        </section>
      ))}
      <Avulsos a={dados.avulsos} />
      <section className="ci-rua" aria-labelledby="ci-ch-t">
        <h3 id="ci-ch-t">Chamados</h3>
        <Chamados chamados={dados.chamados} esquecidos={dados.esquecidos} />
      </section>
    </div>
  );
}


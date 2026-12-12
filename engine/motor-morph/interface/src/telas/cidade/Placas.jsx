// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Sinal from "./Sinais.jsx";
import { MAX_VIDEOS_RUA, U, dataCurta, duracao, estimada, explicacao, nomeDaRua, nomeDoBairro, palavraDoEstado } from "./comum.js";

// as placas do mapa: só texto real do servidor; dado ausente = "não informado"

export function textoProximo(placa) {
  if (!placa || (!placa.agenda && !placa.proximo)) return "Agenda do Oráculo: não disponível";
  const px = placa.proximo;
  if (!px) return "Próximo conteúdo: sem data prevista";
  return `Próximo conteúdo: ${px.titulo}, ${dataCurta(px.data)}${px.hora ? " " + px.hora : ""} — ${px.video ? "vídeo " + px.video.rotulo : "sem vídeo ligado"}`;
}

// tirar do mapa (só guarda) ou apagar o canal de vez (no Oráculo, com a confirmação de lá): pedido de 10/12, o caminho estava
// escondido em Mais > Ruas
export function TirarOuApagar({ rua, aoGuardar }) {
  return (
    <span className="ci-linha" data-fn="ci_apagar_canal_caminho">
      {aoGuardar && (
        <button type="button" className="bt bt-pequeno" onClick={() => aoGuardar(rua)} aria-label={`Tirar do mapa: ${nomeDaRua(rua.nome)}`}
          title="Guarda a rua: ela some do mapa, nada é apagado e dá para trazer de volta em Ruas">Tirar do mapa</button>
      )}
      {rua.origem === "oraculo" && !rua.orfa && (
        <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/oraculo/ficha?canal=" + U(rua.id))} aria-label={`Apagar o canal de vez, no Oráculo: ${rua.nome}`}
          title="Abre a ficha do canal no Oráculo; lá o botão Apagar canal pede confirmação. Os vídeos não são apagados.">Apagar o canal de vez</a>
      )}
    </span>
  );
}

// placa da rua: o canal, o bairro, as contagens e o próximo conteúdo da agenda
export function PlacaRua({ rua, aoGuardar }) {
  const p = rua.placa || {};
  return (
    <div className="ci-plc ci-plc-rua" role="group" aria-label={`Placa da ${nomeDaRua(rua.nome)}`} tabIndex={0}>
      <strong className="ci-plc-nome">{rua.nome}</strong>
      <span className="ci-plc-cont">Produzindo {p.videos_produzindo ?? "não informado"} · Esperando você {p.esperando_voce ?? "não informado"} · Algo errado {p.algo_errado ?? "não informado"} · Prontos {rua.placar?.prontos ?? "não informado"}</span>
      {p.proximo && p.proximo.atrasado && <span className="ci-etiqueta ci-novo">ATRASADO</span>}
      <span className="ci-plc-mais">
        {rua.bairro && <span>{nomeDoBairro(rua.bairro)}</span>}
        <span className="ci-etiquetas">
          {rua.fase === "paused" && <span className="ci-etiqueta">Em pausa</span>}
          {rua.sem_registro && <span className="ci-etiqueta">Só existe nos vídeos</span>}
          {rua.orfa && <span className="ci-etiqueta">Rua órfã: o canal não existe mais no Oráculo</span>}
        </span>
        <span>{textoProximo(p)}</span>
        {rua.origem === "oraculo" && (
          <a className="ci-link" href={hrefDe("/oraculo/ficha?canal=" + U(rua.id))}>Abrir no Oráculo<ExternalLink className="ico ico-p" aria-hidden="true" /></a>
        )}
        <TirarOuApagar rua={rua} aoGuardar={aoGuardar} />
      </span>
    </div>
  );
}

// placa da casa e da moradora: quem é, o estado (forma + palavra) e o que faz agora
export function PlacaCasa({ rua, c }) {
  const vs = rua.videos || [];
  const sv = rua.placar && rua.placar.guarda; // o servidor conta TODOS os vídeos da rua; sem esse campo, conta os da lista (só os mais recentes)
  const g = k => (sv ? sv[k] ?? 0 : vs.filter(v => v.guarda === k).length);
  return (
    <div className="ci-plc ci-plc-casa" aria-hidden="true">
      <strong className="ci-plc-nome">{c.nome} <span className="texto-p">({c.etapa_nome})</span></strong>
      <span className="ci-linha-estado"><Sinal estado={c.estado} decorativo /> <span className="ci-palavra">{palavraDoEstado(c.estado)}</span></span>
      {c.moradora && c.moradora !== c.nome && <span>Moradora: {c.moradora}</span>}
      {!c.folha && <span>Em obras: ainda sem desenho próprio</span>}
      {(c.estado === "trabalhando" || explicacao(c)) && <span>{c.estado === "trabalhando" ? "Faz agora: " : ""}{explicacao(c) || "não informado"}{estimada(c) ? " (estimado)" : ""}</span>}
      {c.casa === "guarda" && <span data-fn="ci_selo_guarda">Selo da guarda: {g("aprovou")} aprovou, {g("barrou")} barrou, {g("ainda_nao")} ainda não conferiu{!sv && vs.length >= MAX_VIDEOS_RUA ? ` (só os ${MAX_VIDEOS_RUA} vídeos mais recentes da rua)` : ""}</span>}
    </div>
  );
}

// balão do chamado sobre a casa que parou: o rótulo é o texto pronto do servidor
export function BalaoChamado({ c, href }) {
  const t = c.rotulo || "Chamado";
  return href
    ? <a className={`ci-balao ci-grave-${c.gravidade}`} href={href} aria-label={`Chamado: ${t}. Resolver no Studio.`}>{t}</a>
    : <span className={`ci-balao ci-grave-${c.gravidade}`} role="status">Chamado: {t}</span>;
}

// placa da forja (a placa de vídeo), sobre o Ferreiro
export function PlacaForja({ forja }) {
  const f = forja || {};
  return (
    <span className={`ci-forja ${f.ocupada ? "ci-forja-ocupada" : ""}`}>
      Placa de vídeo: {f.ocupada ? `ocupada${f.tarefa_texto ? ": " + f.tarefa_texto : ""}${typeof f.desde_s === "number" ? ` (${duracao(f.desde_s)})` : ""}` : "livre"}
    </span>
  );
}

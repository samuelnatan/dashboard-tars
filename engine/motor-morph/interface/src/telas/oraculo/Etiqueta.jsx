// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { isLate, STATUSES } from "./nucleo.js";
import { corDe } from "./acoes.js";

// um conteúdo na grade do mês: abre o editor ao clicar e se arrasta para outro dia
export default function Etiqueta({ item, mostrarCanal, arrastar, aoEditar }) {
  const { post, canal } = item;
  const atrasado = isLate(post);
  const status = (STATUSES[post.status] || post.status) + (atrasado ? " · Atrasado" : "");
  const nome = (mostrarCanal ? canal.name + ": " : "") + post.title + ", " + status + (post.time ? ", " + post.time : "");
  const classe = ["oc-etiqueta", "oc-cor-" + corDe(canal), "oc-st-" + post.status, atrasado && "oc-atrasado",
    arrastar.id === post.id && "oc-arrastando"].filter(Boolean).join(" ");
  return (
    <button type="button" className={classe} draggable={!arrastar.ocupado}
      onDragStart={ev => arrastar.inicio(item, ev)} onDragEnd={arrastar.fim}
      onClick={() => aoEditar(item)} aria-label={nome} title={nome} data-fn={atrasado ? "oraculo_atrasado" : undefined}>
      {mostrarCanal && <span className="oc-etiqueta-canal">{canal.name}</span>}
      <span className="oc-etiqueta-titulo">{post.time && <b>{post.time} </b>}{post.title}</span>
    </button>
  );
}

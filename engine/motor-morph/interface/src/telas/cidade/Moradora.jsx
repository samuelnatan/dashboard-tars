// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { memo, useLayoutEffect, useRef } from "react";
import { FOLHA_DA_CASA, palavraDoEstado } from "./comum.js";
import { registrar } from "./andar.js";

// folhas de 440x186 (8 colunas x 3 linhas de 55x62); a moradora sem folha usa a figura de obras (um quadro só)
const FOLHAS = import.meta.glob("./elenco/*-55x62.png", { eager: true, query: "?url", import: "default" });
const arquivo = nome => FOLHAS[`./elenco/${nome}-55x62.png`];
// a casa (ou o portão) do mapa cuja folha não está no programa: aparece na figura de obras (mesma regra do mapa, CamadaRua)
export const casaEmObras = k => !!k && !!k.moradora && !arquivo(k.moradora.folha || FOLHA_DA_CASA[k.chave] || k.chave);
const px = n => `calc(${n} * var(--z) * 1px)`;

// m = objeto moradora do mapa (x, y dos pés, folha, linha, espelho); chave/poli dizem por onde ela pode passear (andar.js).
// Clicar nela faz o mesmo que clicar na casa: href abre o Studio, senão aoClique abre a ficha. children vão junto com ela (o sinal).
// A área de clique dela é só para o mouse (o teclado usa a casa, que tem o mesmo destino): por isso fica fora da ordem do Tab.
function Moradora({ m, estado, nome, calmo, chave, poli, propria, outras, href, aoClique, sobre, children }) {
  const url = m.folha && arquivo(m.folha);
  const obras = !url;
  const el = useRef(null), quadro = useRef(null), agente = useRef(null);
  const atual = useRef({});
  atual.current = { estado, calmo, chave, poli, propria, outras, x: m.x, y: m.y };
  // a moradora com folha anda (o quadro e a posição são do laço de andar.js); a de obras fica parada na figura de obras
  useLayoutEffect(() => {
    if (obras) return undefined;
    const [g, sair] = registrar(el.current, quadro.current, () => atual.current, m.linha || 0, m.espelho);
    agente.current = g;
    return sair;
  }, [obras]); // eslint-disable-line react-hooks/exhaustive-deps
  const estilo = obras
    ? { backgroundImage: `url(${arquivo("obras")})`, backgroundSize: "100% 100%", backgroundPosition: "0 0", transform: m.espelho ? "scaleX(-1)" : undefined }
    : { backgroundImage: `url(${url})`, backgroundSize: `${px(440)} ${px(186)}` };
  const prender = v => () => { if (agente.current) agente.current.preso = v; };
  const clique = { className: "ci-mor-clique", "aria-hidden": "true", draggable: false, tabIndex: -1, onPointerEnter: prender(true), onPointerLeave: prender(false), ...sobre };
  return (
    <div ref={el} className={`ci-moradora ci-mor-${estado}`} data-fn="ci_moradoras_andam" style={{ left: px(m.x - 27), top: px(m.y - 61), width: px(55), height: px(62), "--pe": Math.round(m.y) }}>
      <div ref={quadro} className="ci-mor-quadro" data-fn="ci_moradoras_completas" role="img" aria-label={`${nome}: ${palavraDoEstado(estado).toLowerCase()}${obras ? " (moradora em obras)" : ""}`} style={estilo} />
      {children}
      {href ? <a href={href} data-fn="ci_clique_abre_studio" {...clique} /> : <button type="button" onClick={aoClique} {...clique} />}
    </div>
  );
}

export default memo(Moradora);

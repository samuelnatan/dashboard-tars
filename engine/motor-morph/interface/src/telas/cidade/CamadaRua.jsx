// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { memo, useState } from "react";
import Sinal from "./Sinais.jsx";
import Moradora, { casaEmObras } from "./Moradora.jsx";
import { BalaoChamado, PlacaCasa, PlacaForja, PlacaRua } from "./Placas.jsx";
import { FOLHA_DA_CASA, GRAVIDADE, hrefDoStudio, nomeDaRua, palavraDoEstado } from "./comum.js";

export const px = n => `calc(${n} * var(--z) * 1px)`;
const ponto = p => ({ left: px(p.x), top: px(p.y) });
// balão ou placa que encostaria na borda do mapa vira para dentro: "meia" é metade da largura dele em pixels da tela
const dentro = (x, larg, meia) => `clamp(${meia}px, calc(${x} * var(--z) * 1px), calc(${larg} * var(--z) * 1px - ${meia}px))`;
const pontoD = (p, larg, meia) => ({ left: dentro(p.x, larg, meia), top: px(p.y) });
// área clicável pelo polígono: clip-path em porcentagem da própria caixa. Os polígonos das casas se sobrepõem: o z-index é o pé da casa
// (quanto mais para baixo no desenho isométrico, mais perto de quem olha), então o clique vai para a casa que está desenhada na frente
export function caixaPoli(cx, frente) {
  const L = Math.max(1, cx.largura), A = Math.max(1, cx.altura);
  const pts = cx.poligono.map(([x, y]) => `${(((x - cx.x) / L) * 100).toFixed(2)}% ${(((y - cx.y) / A) * 100).toFixed(2)}%`);
  return { left: px(cx.x), top: px(cx.y), width: px(cx.largura), height: px(cx.altura), clipPath: `polygon(${pts.join(",")})`, ...(frente ? { zIndex: Math.round(cx.y + cx.altura) } : null) };
}

function nomeAcessivel(rua, c) {
  const v = (c.videos || []).find(x => x.bloco);
  const bloco = c.estado === "trabalhando" && v ? `, bloco ${v.bloco}${v.blocos_total ? " de " + v.blocos_total : ""}` : "";
  return `${c.etapa_nome}, ${nomeDaRua(rua.nome)}: ${c.moradora || c.nome} ${palavraDoEstado(c.estado).toLowerCase()}${bloco}.`;
}
// para onde o clique leva: o vídeo que a casa mostra (o servidor já escolhe o que está em produção, senão o mais recente)
function destino(c) {
  const v = (c.videos || [])[0];
  return `Abrir no Studio${v && v.titulo ? `: ${v.titulo}, etapa ${c.etapa_nome}` : `: etapa ${c.etapa_nome}`}.`;
}

const Casa = memo(function Casa({ rua, c, mc, chamado, forja, calmo, emFoco, setFoco, aoFicha, largura, escala, poli, outras }) {
  const href = hrefDoStudio(c.endereco);
  const sobre = { onMouseEnter: () => setFoco(c.casa), onMouseLeave: () => setFoco(null), onFocus: () => setFoco(c.casa), onBlur: () => setFoco(null) };
  // mapa desenhado antes das folhas novas traz folha nula: usa a folha da casa, que existe no programa
  const m = mc.moradora.folha ? mc.moradora : { ...mc.moradora, folha: FOLHA_DA_CASA[mc.chave] || mc.chave };
  const obras = casaEmObras(mc); // folha fora do programa: figura de obras e martelo
  const cima = m.y - 62;
  return (
    <>
      <div className={`ci-halo ci-halo-${c.estado}`} style={ponto(mc.porta)} aria-hidden="true" />
      {c.estado === "trabalhando" && mc.chamine && <span className="ci-fumaca" style={ponto(mc.chamine)} aria-hidden="true"><i /><i /><i /></span>}
      <Moradora m={m} estado={c.estado} nome={c.moradora || c.nome} calmo={calmo} chave={mc.chave} poli={poli} propria={mc.caixa.poligono} outras={outras} href={href} aoClique={() => aoFicha(rua, c)} sobre={sobre}>
        <div className="ci-sobre" style={{ left: "50%", top: 0 }} aria-hidden="true">
          <Sinal estado={c.estado} decorativo />
          {obras && <Sinal estado="obras" decorativo />}
        </div>
      </Moradora>
      {(escala >= 2 || c.estado !== "concluida") && (
        <span className="ci-nome-casa" style={{ left: px(mc.placa.x), top: px(mc.placa.y - mc.placa.altura / 2 - 1) }} aria-hidden="true">{c.nome}</span>
      )}
      {chamado && !emFoco && <div className="ci-sobre ci-sobre-chamado" style={pontoD({ x: m.x, y: Math.min(cima - 12, mc.placa.y - mc.placa.altura / 2 - 1) }, largura, 90)}><BalaoChamado c={chamado} href={hrefDoStudio(chamado.endereco)} /></div>}
      {c.casa === "ferreiro" && forja && <div className="ci-sobre ci-sobre-pe" style={pontoD(m, largura, 130)}><PlacaForja forja={forja} /></div>}
      {href
        ? <a className="ci-poli" style={caixaPoli(mc.caixa, true)} href={href} aria-label={nomeAcessivel(rua, c) + " " + destino(c)} data-fn="ci_predio_abrir" {...sobre} />
        : <button type="button" className="ci-poli" style={caixaPoli(mc.caixa, true)} aria-label={nomeAcessivel(rua, c) + " Abrir a ficha da casa."} onClick={() => aoFicha(rua, c)} {...sobre} />}
      <button type="button" className={`ci-plaquinha ci-est-${c.estado}`} style={{ ...ponto(mc.placa), width: px(mc.placa.largura), height: px(mc.placa.altura) }}
        aria-label={`Ficha da casa ${c.nome}, ${nomeDaRua(rua.nome)}`} onClick={() => aoFicha(rua, c)} {...sobre} />
      {emFoco && <div className="ci-flutua" style={pontoD(mc.placa, largura, 135)}><PlacaCasa rua={rua} c={c} /></div>}
    </>
  );
});

// as casas, as moradoras, os sinais e as placas de UMA rua, por cima do mapa (todas as medidas vêm do JSON do mapa)
export default memo(function CamadaRua({ rua, mrua, chamados, forja, calmo, aoFicha, aoGuardar, largura, escala, outras }) {
  const [foco, setFoco] = useState(null);
  const lista = [...(mrua.casas || []), { ...mrua.portao, chave: "guarda" }];
  const mais = [...chamados].sort((a, b) => (GRAVIDADE[a.gravidade] ?? 9) - (GRAVIDADE[b.gravidade] ?? 9));
  const pts = mrua.caixa.poligono.map(p => p.join(",")).join(" ");
  return (
    <section aria-label={nomeDaRua(rua.nome)} data-rua={rua.id}>
      {chamados.length > 0 && (
        <svg className="ci-contorno" viewBox={`0 0 ${mrua.caixa.x + mrua.caixa.largura + 40} ${mrua.caixa.y + mrua.caixa.altura + 40}`} preserveAspectRatio="xMinYMin meet"
          style={{ width: px(mrua.caixa.x + mrua.caixa.largura + 40), height: px(mrua.caixa.y + mrua.caixa.altura + 40) }} aria-hidden="true">
          <polygon points={pts} />
        </svg>
      )}
      <div className="ci-flutua ci-flutua-rua" style={ponto(mrua.placa_nome)}><PlacaRua rua={rua} aoGuardar={aoGuardar} /></div>
      {lista.map(mc => {
        const c = (rua.casas || []).find(x => x.casa === mc.chave);
        if (!c || !mc.caixa || !mc.moradora) return null;
        return <Casa key={mc.chave} rua={rua} c={c} mc={mc} forja={forja} calmo={calmo} emFoco={foco === mc.chave} setFoco={setFoco} aoFicha={aoFicha} largura={largura} escala={escala} poli={mrua.caixa.poligono} outras={outras}
          chamado={mais.find(x => x.casa === mc.chave)} />;
      })}
    </section>
  );
});

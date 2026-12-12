// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Captions, Check, Copy, Mic, Pencil, RefreshCw, Repeat, Scissors, Trash2, Volume2 } from "lucide-react";
import { fixar, seqDe } from "./dados.js";

// menu solto na tela: setas andam, Esc e Tab fecham, clique fora fecha (menos no botão que abriu)
function useMenu(x, y, dono, aoFechar) {
  const ref = useRef(null), fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    let px = x;
    if (px + w > window.innerWidth - 16) px = dono ? dono.getBoundingClientRect().left - w - 8 : window.innerWidth - w - 16;
    fixar(el, Math.max(16, px), Math.max(16, Math.min(y, window.innerHeight - h - 16)));
  }, [x, y, dono]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const primeiro = el.querySelector("button:not([disabled])");
    if (primeiro) primeiro.focus();
    const sair = volta => { fechar.current(); if (volta && dono && dono.isConnected) dono.focus(); };
    const fora = ev => { if (!el.contains(ev.target) && !(dono && dono.contains(ev.target))) sair(false); };
    const tecla = ev => {
      if (ev.key === "Escape" || ev.key === "Tab") { ev.preventDefault(); sair(true); return; }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
      ev.preventDefault();
      const bs = [...el.querySelectorAll("button:not([disabled])")];
      if (!bs.length) return;
      const i = bs.indexOf(document.activeElement);
      bs[(i + (ev.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus();
    };
    document.addEventListener("pointerdown", fora);
    el.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fora); el.removeEventListener("keydown", tecla); };
  }, [dono]);
  return ref;
}

// menu de cada trilha: renomear, ordem, papel e apagar (as mesmas operações "trilha" da tela atual)
export function MenuTrilha({ e, tid, x, y, dono, aoFechar, fazer, setRenomeando }) {
  const [armado, setArmado] = useState(false);
  const ref = useMenu(x, y, dono, aoFechar);
  const seq = seqDe(e), k = seq.trilhas.findIndex(t => t.id === tid), t = seq.trilhas[k];
  if (!t) return null;
  const ir = args => { aoFechar(); if (dono && dono.isConnected) dono.focus(); fazer("trilha", { trilha: tid, ...args }); };
  return (
    <div className="menu-pop" ref={ref} role="menu" aria-label={`Mais (renomear, ordem, papel, apagar): ${t.nome}`}>
      <button type="button" role="menuitem" data-fn="li_trilhas" onClick={() => { aoFechar(); setRenomeando(tid); }}><Pencil className="ico" /><span>Renomear</span></button>
      <button type="button" role="menuitem" data-fn="li_trilhas" disabled={k <= 0} onClick={() => ir({ acao: "ordem", posicao: k - 1 })}><ArrowUp className="ico" /><span>Subir</span></button>
      <button type="button" role="menuitem" data-fn="li_trilhas" disabled={k >= seq.trilhas.length - 1} onClick={() => ir({ acao: "ordem", posicao: k + 1 })}><ArrowDown className="ico" /><span>Descer</span></button>
      {t.tipo === "audio" && (
        <>
          <div className="sep" />
          <div role="group" aria-label="Papel da trilha" data-fn="li_trilha_papel">
            <span className="rotulo" aria-hidden="true">Papel da trilha</span>
            {[["fala", "Fala principal", Mic], ["fundo", "Fundo que abaixa na fala", Volume2]].map(([v, n, I]) => (
              <button key={v} type="button" role="menuitemradio" aria-checked={t.papel === v} onClick={() => ir({ acao: "papel", valor: v })}>
                <I className="ico" /><span>{n}</span>{t.papel === v && <Check className="ico marca-check" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="sep" />
      <div className="linha-breve em-breve" data-fn="li_legenda_trilha" title="Legenda própria por trilha chega depois">
        <Captions className="ico" />Legenda própria por trilha<span className="selo selo-breve">em breve</span>
      </div>
      <div className="sep" />
      <button type="button" role="menuitem" data-fn="li_trilha_apagar" className={"perigo" + (armado ? " confirmar" : "")}
        onClick={() => (armado ? ir({ acao: "apagar" }) : setArmado(true))}>
        <Trash2 className="ico" /><span>{armado ? "Toque de novo para apagar (dá para desfazer)" : "Apagar a trilha (e os clipes dela)"}</span>
      </button>
    </div>
  );
}

// menu do botão direito no clipe
export function MenuClipe({ e, c, agulha, ed, x, y, aoFechar, dividir, duplicar, apagar, refazerBloco, trocarMidia }) {
  const dono = c ? document.querySelector(`[data-c="${CSS.escape(c.id)}"]`) : null;
  const ref = useMenu(x, y, dono, aoFechar);
  useEffect(() => { if (!c) aoFechar(); }, [c, aoFechar]);
  if (!c || !e) return null;
  const o = c.origem || {}, dentro = c.inicio < agulha && agulha < c.inicio + c.dur;
  const fazer = f => () => { aoFechar(); if (dono && dono.isConnected) dono.focus(); f(); };
  return (
    <div className="menu-pop" ref={ref} role="menu" aria-label={`Clipe ${c.nome || c.id}`}>
      <button type="button" role="menuitem" disabled={!ed || !dentro} onClick={fazer(dividir)} title={dentro ? "" : "Ponha a agulha em cima do clipe"}>
        <Scissors className="ico" /><span>Dividir na agulha (C)</span></button>
      <button type="button" role="menuitem" disabled={!ed} onClick={fazer(duplicar)}><Copy className="ico" /><span>Duplicar (Ctrl+D)</span></button>
      <button type="button" role="menuitem" disabled={!ed} onClick={fazer(() => apagar(false))}><Trash2 className="ico" /><span>Apagar (Delete)</span></button>
      <button type="button" role="menuitem" disabled={!ed} onClick={fazer(() => apagar(true))}
        title="Apaga e puxa o resto para trás (com a sincronia, a voz daquele trecho sai junto)"><Trash2 className="ico" /><span>Apagar e fechar (Shift+Delete)</span></button>
      <div className="sep" />
      <button type="button" role="menuitem" data-fn="li_recriar_bloco" disabled={!ed || !o.bloco} onClick={fazer(() => refazerBloco(o.bloco))}>
        <RefreshCw className="ico" /><span>{o.bloco ? `Refazer o bloco ${o.bloco} pelo MOTOR MORPH` : "Refazer o bloco"}</span></button>
      <button type="button" role="menuitem" data-fn="li_trocar_midia" disabled={!ed || o.cena == null} onClick={fazer(trocarMidia)}>
        <Repeat className="ico" /><span>Trocar a mídia da cena</span></button>
      <div className="linha-breve em-breve" title="Chega depois">Copiar e colar efeitos · velocidade · marcador<span className="selo selo-breve">em breve</span></div>
    </div>
  );
}

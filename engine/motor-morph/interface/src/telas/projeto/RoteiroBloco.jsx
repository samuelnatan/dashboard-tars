// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Play, RefreshCw, Trash2 } from "lucide-react";
import { fmt } from "./comum.js";

// um bloco do roteiro, editável à mão; mover e apagar valem só para a edição até salvar
export default function RoteiroBloco({ i, valor, salvo, ultimo, desligado, aoMudar, aoFoco, aoSair, aoMover, aoApagar }) {
  const ta = useRef(null);
  const [apagando, setApagando] = useState(false);
  const ajustar = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  };
  useLayoutEffect(ajustar, [valor]);
  useEffect(() => {
    if (!ta.current || typeof ResizeObserver === "undefined") return undefined;
    let largura = 0;
    // a altura depende da largura: refaz quando a coluna muda de tamanho
    const ro = new ResizeObserver(([x]) => { const w = Math.round(x.contentRect.width); if (w !== largura) { largura = w; ajustar(); } });
    ro.observe(ta.current);
    return () => ro.disconnect();
  }, []);
  const rotulo = i ? `Bloco ${i}` : "Gancho";
  const editado = valor.trim() !== (salvo || "");

  return (
    <article className={"cartao compacto bloco" + (editado ? " editado" : "")}>
      <div className="bloco-cab">
        <span className="bloco-num" aria-hidden="true">{i + 1}</span>
        <label className="bloco-titulo" htmlFor={"rt-bloco-" + i}>{rotulo}{editado ? " · editado" : ""}</label>
        <div className="bloco-acoes">
          <span className="bloco-breve em-breve">
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" disabled aria-disabled="true" aria-label="Ouvir este bloco (em breve)"><Play className="ico" /></button>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" disabled aria-disabled="true" aria-label="Reescrever este bloco (em breve)"><RefreshCw className="ico" /></button>
            <span className="selo selo-breve">em breve</span>
          </span>
          {apagando ? (
            <>
              <button type="button" className="bt bt-pequeno" onClick={() => { setApagando(false); aoApagar(); }}>Sim, apagar</button>
              <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setApagando(false)}>Não</button>
            </>
          ) : (
            <>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label={`Subir o bloco ${i + 1}`} title="Subir"
                disabled={desligado || i === 0} onClick={() => aoMover(-1)}><ArrowUp className="ico" /></button>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label={`Descer o bloco ${i + 1}`} title="Descer"
                disabled={desligado || ultimo} onClick={() => aoMover(1)}><ArrowDown className="ico" /></button>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label={`Apagar o bloco ${i + 1}`} title="Apagar"
                disabled={desligado} onClick={() => setApagando(true)}><Trash2 className="ico" /></button>
            </>
          )}
        </div>
      </div>
      <textarea ref={ta} id={"rt-bloco-" + i} className="bloco-texto" rows={3} value={valor} readOnly={desligado}
        onChange={ev => aoMudar(ev.target.value)} onFocus={aoFoco} onBlur={aoSair} />
      <div className="bloco-pe">
        <span className="bloco-conta">{fmt(valor.trim().length)} caracteres</span>
      </div>
    </article>
  );
}

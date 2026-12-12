// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef } from "react";
import { ChevronDown, Film, Folder, Mic, Type, X } from "lucide-react";
import { IDIOMAS, durVoz, fmt, useFecharFora } from "./comum.js";

const EXEMPLOS = [["Frase curta", "Petra foi esculpida direto na rocha, no sul da Jordânia."],
  ["Duas frases", "Petra foi esculpida direto na rocha por um povo de mercadores, os nabateus. Por séculos, só os beduínos da região sabiam onde ela ficava."]];

export default function Texto({ v, mudar, texto, aoTexto, cpm, campoRef, erro, nota }) {
  const interna = useRef(null); const campo = campoRef || interna;
  const menu = useRef(null);
  useFecharFora(menu);
  const n = [...texto].length;
  const exemplo = t => {
    aoTexto(t);
    if (menu.current) menu.current.open = false;
    if (campo.current) campo.current.focus();
  };
  return (
    <div className="pilha">
      <section className={"caixa-pedido caixa-texto" + (erro ? " invalida" : "")} aria-label="Texto para narrar" data-fn="vz_texto">
        <div className="caixa-cab">
          <label className="rotulo" htmlFor="vz-texto">Texto para narrar</label>
          <div className="fila">
            <span className="fila" data-fn="vz_idioma_texto">
              <label className="texto-p" htmlFor="vz-idioma">Idioma do texto</label>
              <select className="campo campo-p" id="vz-idioma" value={v.idioma} onChange={e => mudar("idioma", e.target.value)}>
                {IDIOMAS.map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
              </select>
            </span>
            <details className="menu-suspenso" ref={menu} data-fn="vz_texto_exemplo">
              <summary className="bt bt-fantasma bt-pequeno"><Type className="ico ico-p" />Texto de exemplo<ChevronDown className="ico seta" /></summary>
              <div className="menu-lista">
                {EXEMPLOS.map(([nome, t]) => <button key={nome} type="button" onClick={() => exemplo(t)}>{nome}</button>)}
              </div>
            </details>
          </div>
        </div>
        <textarea id="vz-texto" ref={campo} rows={12} maxLength={50000} value={texto} onChange={e => aoTexto(e.target.value)}
          placeholder="Cole aqui o texto que a voz vai falar (até 50.000 caracteres)."
          aria-invalid={!!erro} aria-describedby={erro ? "vz-texto-erro" : undefined} />
        {erro && <p id="vz-texto-erro" className="texto-p dica-erro caixa-nota">{erro}</p>}
        <div className="caixa-rodape">
          <div className="chips">
            <button type="button" className="chip" disabled={!texto} onClick={() => { aoTexto(""); if (campo.current) campo.current.focus(); }}><X className="ico" />Limpar</button>
          </div>
          <span className="caixa-contagem" aria-live="polite"><strong>{fmt(n)}</strong> / 50.000 caracteres com espaços · ~{durVoz(n, cpm)}</span>
        </div>
        <p className="texto-p caixa-nota">{nota || "Divide em blocos de 220 caracteres; se o PC cair, gerar de novo continua do bloco onde parou."}</p>
      </section>

      <section className="cartao compacto audio-arquivo" aria-label="Narração de um arquivo de vídeo">
        <div className="audio-cab">
          <Film className="ico" />
          <div>
            <div className="linha-titulo">Já tem a narração gravada num vídeo? <span className="selo selo-breve">em breve</span></div>
            <div className="texto-p">O áudio do arquivo vira a narração (MP4, MOV, WEBM).</div>
          </div>
        </div>
        <div className="audio-campos">
          <input className="campo" type="text" aria-label="Arquivo de vídeo" placeholder="Caminho do arquivo de vídeo" disabled aria-disabled="true" />
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Folder className="ico ico-p" />Escolher arquivo</button>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Mic className="ico ico-p" />Usar o áudio deste arquivo</button>
        </div>
      </section>
    </div>
  );
}

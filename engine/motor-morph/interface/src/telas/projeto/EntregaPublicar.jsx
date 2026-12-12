// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { CalendarDays, Copy, Type } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { fmt } from "./comum.js";
import { tituloDe } from "./dadosEntrega.js";
import { Breve } from "./EntregaPecas.jsx";

export default function EntregaPublicar({ p }) {
  const avisar = useAvisar();
  const original = tituloDe(p);
  const [titulo, setTitulo] = useState(original);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { setTitulo(original); }, [original]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(titulo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch (e) {
      avisar("O navegador não deixou copiar. Selecione o título e copie (Ctrl+C).", "erro");
    }
  };
  return (
    <section className="cartao en-publicar" aria-labelledby="en-t-pub">
      <div className="cartao-cab">
        <h2 className="titulo-secao" id="en-t-pub">Para publicar</h2>
        <span className="texto-p">Publicar no YouTube fica com você</span>
      </div>

      <div className="campo-bloco">
        <div className="en-campo-cab">
          <label className="rotulo" htmlFor="en-titulo-pub">Título</label>
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={copiar} disabled={!titulo}><Copy className="ico ico-p" />{copiado ? "Copiado" : "Copiar"}</button>
        </div>
        <input id="en-titulo-pub" className="campo" type="text" value={titulo} onChange={ev => setTitulo(ev.target.value)} />
        <p className="texto-p" aria-live="polite">{fmt(titulo.length)} de 100 caracteres · mudar aqui é só para copiar; o projeto continua com o título dele</p>
      </div>

      <div className="campo-bloco em-breve" aria-disabled="true" data-fn="postagem">
        <div className="en-campo-cab">
          <label className="rotulo" htmlFor="en-descricao-pub">Descrição</label>
          <span className="fila"><button type="button" className="bt bt-fantasma bt-pequeno" disabled><Copy className="ico ico-p" />Copiar</button><Breve /></span>
        </div>
        <textarea id="en-descricao-pub" className="campo" rows={6} disabled placeholder="A descrição pronta para colar ainda não existe no MOTOR MORPH." />
      </div>

      <div className="en-breve-lista">
        <div className="en-breve-item em-breve" aria-disabled="true" data-fn="en_titulos">
          <Type className="ico ico-p" />
          <span className="linha-texto"><span className="linha-titulo">Outras opções de título</span><span className="linha-meta">Falta construir no MOTOR MORPH.</span></span>
          <Breve />
        </div>
        <div className="en-breve-item em-breve" aria-disabled="true" data-fn="en_capitulos">
          <CalendarDays className="ico ico-p" />
          <span className="linha-texto"><span className="linha-titulo">Descrição com capítulos</span><span className="linha-meta">Ainda não existe no MOTOR MORPH.</span></span>
          <Breve />
        </div>
      </div>
    </section>
  );
}

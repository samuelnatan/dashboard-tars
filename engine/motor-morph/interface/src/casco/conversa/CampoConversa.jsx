// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ArrowUp, List, Paperclip, Pencil, Search, X } from "lucide-react";
import { useAvisar } from "../avisos.jsx";
import { ACEITA_ANEXO, lerAnexo } from "./dados.js";

const PEDIDOS = [[Search, "Conferir o vídeo agora"], [List, "Resumir o que falta"], [Pencil, "Corrigir um bloco"]];

// pedidos rápidos, anexo de texto e o campo que cresce (Enter envia, Shift+Enter pula linha)
export default function CampoConversa({ texto, setTexto, anexo, setAnexo, aoEnviar, pensando, desligado, comPedidos, mimico, campoRef }) {
  const avisar = useAvisar();
  const calmo = useReducedMotionConfig();
  const arquivoRef = useRef(null);

  useEffect(() => {
    const c = campoRef.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = Math.min(c.scrollHeight, 160) + "px";
  }, [texto, campoRef]);

  const escolher = async ev => {
    const a = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!a) return;
    try {
      setAnexo(await lerAnexo(a));
      if (campoRef.current) campoRef.current.focus();
    } catch (e) { avisar(e.message || String(e), "erro"); }
  };
  const pedir = t => { setTexto(t); if (campoRef.current) campoRef.current.focus(); };
  const pode = !pensando && !desligado && (!!texto.trim() || !!anexo);

  return (
    <>
      {comPedidos && (
        <div className="conversa-chips" role="group" aria-label="Pedidos rápidos">
          {PEDIDOS.map(([Ico, t]) => (
            <button key={t} type="button" className="chip" disabled={desligado} onClick={() => pedir(t)}><Ico className="ico" />{t}</button>
          ))}
        </div>
      )}
      <form className="conversa-campo" data-fn="conversa_projeto" onSubmit={ev => { ev.preventDefault(); aoEnviar(); }}>
        <AnimatePresence initial={false}>
          {anexo && (
            <motion.div key="anexo" className="cv-anexo" initial={calmo ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }} exit={calmo ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
              <Paperclip className="ico ico-p" aria-hidden="true" />
              <span className="cv-anexo-nome">{anexo.nome}</span>
              <small>{anexo.texto.length.toLocaleString("pt-BR")} caracteres</small>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Tirar o anexo" title="Tirar o anexo" onClick={() => setAnexo(null)}>
                <X className="ico ico-p" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <textarea ref={campoRef} rows={1} value={texto} disabled={desligado} aria-label="Mensagem para a Motor MORPH"
          placeholder={mimico ? "Fala com a Motor MORPH… ex.: “copia só as transições”" : "Fala com a Motor MORPH…"}
          onChange={ev => setTexto(ev.target.value)}
          onKeyDown={ev => { if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); aoEnviar(); } }} />
        <div className="conversa-campo-pe">
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Anexar arquivo"
            title="Anexar um arquivo de texto (roteiro, legenda .srt, notas .md)" data-fn="conversa_anexo" disabled={desligado}
            onClick={() => arquivoRef.current && arquivoRef.current.click()}>
            <Paperclip className="ico" />
          </button>
          <input ref={arquivoRef} type="file" accept={ACEITA_ANEXO} hidden aria-label="Anexar arquivo" onChange={escolher} />
          <span className="texto-p">Enter envia · Shift+Enter pula linha</span>
          <button type="submit" className="bt-enviar" aria-label="Enviar (Enter)" title="Enviar (Enter)" disabled={!pode}>
            <ArrowUp className="ico" />
          </button>
        </div>
      </form>
    </>
  );
}

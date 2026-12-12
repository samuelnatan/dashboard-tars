// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Info, Sparkles, Undo2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { desfazerRegra, ensinarRegra, nomeEtapa, numero, resultado, TEXTO_MAX, textoAlcance } from "./dados.js";

export default function Ensinar({ projeto, campoRef, aoMudou, mov }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [rodando, setRodando] = useState(false);
  const [res, setRes] = useState(null);
  const [confirmar, setConfirmar] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);

  async function ensinar(ev) {
    ev.preventDefault();
    const t = texto.trim();
    if (!t || rodando) return;
    setRodando(true); setRes(null); setConfirmar(false);
    try {
      const r = resultado(await ensinarRegra(t, projeto));
      setRes(r);
      if (r.gravou || r.soTexto) { setTexto(""); aoMudou(); }
    } catch (e) {
      avisar(e.message || String(e), "erro");
    } finally {
      setRodando(false);
    }
  }

  async function desfazer() {
    setDesfazendo(true);
    try {
      const x = await desfazerRegra(res.id);
      setRes({ ...res, desfeita: true, voltaram: x.voltaram || [] });
      avisar("Regra desfeita.");
      aoMudou();
    } catch (e) {
      avisar(e.message || String(e), "erro");
    } finally {
      setDesfazendo(false); setConfirmar(false);
    }
  }

  const altura = mov ? { initial: { height: 0, opacity: 0 }, animate: { height: "auto", opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { duration: 0.3 } } : {};

  return (
    <section className="cartao compacto ap-ensinar" aria-labelledby="ap-ensinar-titulo">
      <h2 id="ap-ensinar-titulo" className="ap-ensinar-titulo"><Sparkles className="ico" aria-hidden="true" />Ensinar uma regra</h2>
      <form onSubmit={ensinar}>
        <label htmlFor="ap-ensinar-texto" className="texto-p">
          Diga um gosto seu para os próximos vídeos, do jeito que falaria na conversa.
          {projeto && <> A regra pode valer só para o canal ou o estilo de <strong>{projeto}</strong>.</>}
        </label>
        <textarea id="ap-ensinar-texto" ref={campoRef} className="campo" rows={3} maxLength={TEXTO_MAX} value={texto} readOnly={rodando}
          placeholder="Ex.: as cenas ficaram com zoom demais; quero movimentos mais calmos"
          onChange={ev => setTexto(ev.target.value)} />
        <div className="ap-ensinar-pe">
          <span className="ap-conta">{numero(texto.length)} de {numero(TEXTO_MAX)} caracteres</span>
          <span className="texto-p">A Motor MORPH pergunta a uma IA se isso vira regra (gasta um pouco de crédito). Se virar, já vale.</span>
          <button type="submit" className="bt bt-principal bt-pequeno" disabled={rodando || !texto.trim()} data-fn="conversa_aprendi">
            {rodando ? "Pensando…" : "Ensinar"}
          </button>
        </div>
      </form>

      <AnimatePresence initial={false}>
        {res && (
          <motion.div key="res" className={res.desfeita ? "ap-resultado ap-desfeita" : "ap-resultado"} role="status" {...altura}>
            <div className="ap-resultado-corpo">
              {res.soTexto ? (
                <p className="ap-resultado-regra">{res.soTexto}</p>
              ) : !res.gravou ? (
                <p className="ap-aviso ap-aviso-neutro"><Info className="ico ico-p" aria-hidden="true" />Não guardei como preferência: {res.motivo}.</p>
              ) : (
                <>
                  <div className="fila">
                    <span className={res.desfeita ? "selo" : "selo selo-ok"}>{res.desfeita ? "Regra desfeita" : "Aprendi e já vale"}</span>
                    <span className="texto-p">{nomeEtapa(res.etapa)} · {textoAlcance(res.alcance).texto}</span>
                  </div>
                  <p className="ap-resultado-regra">{res.regra}</p>
                  {!res.desfeita && res.substituiu.map((x, i) => <p className="texto-p" key={i}>Troquei a regra antiga: {x}</p>)}
                  {res.desfeita && (res.voltaram || []).map((x, i) => <p className="texto-p" key={i}>Voltou a valer: {x}</p>)}
                  {res.aviso && !res.desfeita && <p className="ap-aviso"><Info className="ico ico-p" aria-hidden="true" />{res.aviso}</p>}
                  {!res.desfeita && res.id && (
                    <div className="fila">
                      {confirmar ? (
                        <>
                          <button type="button" className="bt bt-pequeno ap-sim" onClick={desfazer} disabled={desfazendo}>
                            {desfazendo ? "Desfazendo…" : "Sim, desfazer"}
                          </button>
                          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirmar(false)} disabled={desfazendo} autoFocus>Não</button>
                        </>
                      ) : (
                        <button type="button" className="bt bt-pequeno" onClick={() => setConfirmar(true)} data-fn="conversa_desfazer_regra">
                          <Undo2 className="ico ico-p" aria-hidden="true" />Desfazer
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

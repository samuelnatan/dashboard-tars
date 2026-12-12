// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { seg } from "../projeto/comum.js";
import { durDe, ehLink, fonteTxt, nCena, segTxt, tipoDe } from "./dados.js";
import { LinhaRev, Miniatura } from "./pecas.jsx";
import TrocarMidia from "./TrocarMidia.jsx";

// a cena selecionada: prévia ilustrativa, narração, origem, revisão e as trocas
export default function CenaLado({ id, p, c, pos, total, aoAnterior, aoProximo, nomes, aoBuscar, recarregar, bloqueado }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [ev, setEv] = useState(false);
  const [gravando, setGravando] = useState(false);
  const ehMotion = c.meio === "motion";
  const em = (p.entrada || {}).motion || {};
  const j = c.juiz || {}, f = c.fonte || {}, rv = c.revisao || {};

  const mudarEstilo = async v => {
    setGravando(true);
    try {
      await configurar(id, { motion: { ...em, estilo: v || null, cores: null } });
      await recarregar();
      avisar("Estilo do motion salvo. Vale para todas as cenas de motion.");
    } catch (er) { avisar(er.message, "erro"); }
    setGravando(false);
  };

  return (
    <aside className="cartao compacto cn-lado" aria-label="Cena selecionada">
      <div className="cartao-cab cn-lado-cab">
        <span className="rotulo">Cena selecionada</span>
        <div className="fila cn-nav">
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Cena anterior" disabled={pos <= 1} onClick={aoAnterior}>
            <ChevronLeft className="ico ico-p" /></button>
          <span className="texto-p" aria-live="polite">{pos > 0 ? `${pos} de ${total}` : "fora do filtro"}</span>
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Próxima cena" disabled={pos < 1 || pos >= total} onClick={aoProximo}>
            <ChevronRight className="ico ico-p" /></button>
        </div>
      </div>

      <div className="cn-previa" data-fn="pr_previa_cena">
        <Miniatura id={id} c={c} grande><span className="selo cn-selo-previa">Prévia ilustrativa</span></Miniatura>
      </div>
      <h3 className="cn-lado-titulo reticencias">Cena {nCena(c.n)} · {tipoDe(c)}</h3>
      <p className="texto-p">{seg(c.ini)} – {seg(c.fim)} · {segTxt(durDe(c))} · {fonteTxt(c)}</p>
      <blockquote className="cn-trecho">“{c.fala}”<span>Trecho da narração</span></blockquote>
      <p className="cn-rot">Descrição visual</p>
      <p className="cn-caixa">{c.descricao || "—"}</p>

      {ehMotion ? (
        <label className="cn-campo">
          <span>Estilo de motion</span>
          <select className="campo" value={em.estilo || ""} disabled={gravando} title="Vale para todas as cenas de motion do projeto"
            onChange={e => mudarEstilo(e.target.value)}>
            <option value="">Cores do estilo do canal</option>
            {em.estilo && !nomes[em.estilo] && <option value={em.estilo}>Estilo atual</option>}
            {Object.entries(nomes).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </label>
      ) : (
        <>
          <p className="cn-rot">Origem do material</p>
          <p className="cn-caixa">{fonteTxt(c)}{f.autor ? " · " + f.autor : ""}{f.licenca ? " · " + f.licenca : ""}</p>
        </>
      )}

      <div className="cn-bloco">
        <h4 className="cn-bloco-titulo">Revisão desta cena</h4>
        <LinhaRev nome="Combina com a fala" dica="O juiz visual confere se o material mostra o assunto da fala, na época e no lugar certos." k={rv.fala} />
        <LinhaRev nome="Fontes e licença" dica="Origem, autor e licença registrados. Julgamento visual não aprova licença." k={rv.licenca} />
        <LinhaRev nome="Enquadramento" dica="Qualidade e problemas vistos pelo juiz: marca d'água, texto na tela, baixa resolução." k={rv.enquadramento} />
        <button type="button" className="bt bt-fantasma bt-pequeno cn-ev-bt" aria-expanded={ev} aria-controls={"cn-ev-" + c.n} onClick={() => setEv(!ev)}>
          {ev ? "Ocultar evidências" : "Ver evidências"}
        </button>
        <AnimatePresence initial={false}>
          {ev && (
            <motion.div key="ev" id={"cn-ev-" + c.n} className="cn-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
              <div className="cn-ev texto-p">
                {j.encaixe ? <p><strong>Juiz:</strong> {String(j.encaixe)}{j.qualidade ? " · qualidade " + j.qualidade : ""}{j.observado ? " — " + j.observado : ""}</p>
                  : <p>Juiz: sem avaliação registrada.</p>}
                {(j.problemas || []).length > 0 && <p><strong>Problemas:</strong> {j.problemas.join(", ")}</p>}
                {ehLink(f.pagina) && (
                  <p><strong>Página de origem:</strong> <a href={f.pagina} target="_blank" rel="noopener noreferrer">abrir fonte<ExternalLink className="ico ico-p" /></a>
                    {f.trecho ? ` · trecho ${f.trecho[0]}–${f.trecho[1]} s` : ""}</p>
                )}
                {c.motivo_reserva && <p><strong>Por que caiu na reserva:</strong> {String(c.motivo_reserva)}</p>}
                {c.trocar && <p><strong>Trocar:</strong> {String(c.trocar)}</p>}
                {ehMotion && c.motion && <p><strong>Motion:</strong> {String(c.motion.modelo || "")} · {String(c.motion.texto || c.motion.valor || "")}</p>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <TrocarMidia id={id} p={p} c={c} aoBuscar={aoBuscar} aoTrocado={recarregar} bloqueado={bloqueado} />
    </aside>
  );
}

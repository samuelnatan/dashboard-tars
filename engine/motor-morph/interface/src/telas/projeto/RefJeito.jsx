// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Check, Pencil, Save } from "lucide-react";
import { configurar } from "../../projeto.js";
import { MOLDES, fmt, minutos, refsCheias } from "./comum.js";
import { mediaRefs } from "./dadosPlano.js";

// o que a leitura das referências trouxe (editável até aplicar) e o que a Motor MORPH usa delas hoje
export default function RefJeito({ p, id, jeito, aoDescartar, rodar, ocupado, recarregar, avisar }) {
  const reduzir = useReducedMotionConfig();
  const e = p.entrada || {}, n = refsCheias(e).length, media = mediaRefs(e);
  const [tom, setTom] = useState("");
  const [estr, setEstr] = useState("");
  useEffect(() => { if (jeito) { setTom(jeito.tom || ""); setEstr(jeito.estrutura || ""); } }, [jeito]);
  const aplicar = () => rodar("aplicar", async () => {
    await configurar(id, { tom: tom.trim(), estrutura: estr.trim(), publico: e.publico || jeito.publico });
    await recarregar();
    aoDescartar();
    avisar("Aplicado ao projeto. Vale na próxima geração do roteiro.");
  });

  return (
    <section className="cartao pp-resultado" aria-label="O jeito das referências">
      <div className="cartao-cab">
        <h3 className="titulo-secao">O jeito das referências</h3>
        {jeito && <span className="selo"><Pencil className="ico" style={{ width: 12, height: 12 }} />editável</span>}
      </div>

      <AnimatePresence initial={false}>
        {jeito && (
          <motion.div key="lido" className="pp-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <p className="pp-nota"><span className="ponto lilas" />
              <span>Lido de {n} referência{n > 1 ? "s" : ""}. Nada muda até você aplicar. Frases e fatos das referências não são copiados.</span>
            </p>
            <div className="pp-tracos">
              <label className="pp-traco"><span className="rotulo">Tom</span>
                <textarea className="campo" rows={2} value={tom} onChange={ev => setTom(ev.target.value)} /></label>
              <label className="pp-traco"><span className="rotulo">Estrutura</span>
                <textarea className="campo" rows={2} value={estr} onChange={ev => setEstr(ev.target.value)} /></label>
              <div className="pp-traco"><span className="rotulo">Público</span>
                <p className="texto-2">{jeito.publico || "—"}{e.publico ? " · o público do projeto fica como está" : ""}</p></div>
            </div>
            <div className="fila pp-acoes">
              <button type="button" className="bt bt-principal" onClick={aplicar} disabled={!!ocupado} data-fn="nv_ler_jeito">
                <Check className="ico ico-p" />{ocupado === "aplicar" ? "Aplicando…" : "Aplicar"}
              </button>
              <button type="button" className="bt bt-fantasma" onClick={aoDescartar}>Cancelar</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <h4 className="pp-sub-tit">O que a Motor MORPH usa delas</h4>
      <dl className="pp-usa">
        <div><dt>Tom</dt><dd>{e.tom || "—"}</dd></div>
        <div><dt>Estrutura</dt><dd><Estrutura id={id} e={e} rodar={rodar} ocupado={ocupado} avisar={avisar} recarregar={recarregar} /></dd></div>
        <div><dt>Público</dt><dd>{e.publico || "—"}</dd></div>
      </dl>

      <div className="pp-tamanho-medio">
        <div><span className="rotulo">Tamanho médio</span><strong>{n ? `★ ${fmt(media)} caracteres` : "—"}</strong></div>
        <span className="texto-p">{n ? `~${minutos(media, p)} min, estimativa` : "anexe uma referência"}</span>
      </div>

      <div className="pp-molde em-breve" aria-disabled="true">
        <div className="pp-molde-cab">
          <span className="rotulo">Molde da estrutura</span>
          <button type="button" className="bt bt-fantasma bt-pequeno" disabled><Pencil className="ico ico-p" />Editar</button>
          <span className="selo selo-breve">em breve</span>
        </div>
        <p className="texto-p">As partes do molde e o tamanho de cada uma ainda não disponíveis.</p>
      </div>

      <div className="fila pp-acoes">
        <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">
          <Save className="ico ico-p" />Salvar como predefinição<span className="selo selo-breve">em breve</span>
        </button>
      </div>
    </section>
  );
}

// Automática (a IA decide), uma das 8 famílias do MOTOR MORPH ou escrita à mão
function Estrutura({ id, e, rodar, ocupado, avisar, recarregar }) {
  const m = e.molde === 0 || e.molde ? String(e.molde) : "", livreSalvo = m === "" && !!e.estrutura;
  const [livre, setLivre] = useState(livreSalvo);
  const [texto, setTexto] = useState(livreSalvo ? e.estrutura : "");
  const campo = useRef(null);
  useEffect(() => { setLivre(livreSalvo); setTexto(livreSalvo ? e.estrutura : ""); }, [livreSalvo, e.estrutura]);
  const gravar = campos => rodar("estrutura", async () => {
    await configurar(id, campos);
    await recarregar();
    avisar("Vale na próxima geração do roteiro.");
  });
  const mudar = v => {
    if (v === "livre") { setLivre(true); setTimeout(() => campo.current && campo.current.focus(), 0); return; }
    setLivre(false);
    gravar({ molde: v, estrutura: "" });
  };
  const fechar = () => { if (texto.trim() !== (livreSalvo ? e.estrutura : "")) gravar({ molde: "", estrutura: texto.trim() }); };
  return (
    <div className="pp-estrutura" data-fn="nv_estrutura">
      <select className="campo" aria-label="Estrutura do roteiro" value={livre ? "livre" : m} onChange={ev => mudar(ev.target.value)}
        disabled={ocupado === "estrutura"}>
        <option value="">Automática · IA decide</option>
        {MOLDES.map((t, i) => <option key={i} value={String(i)}>{t}</option>)}
        <option value="livre">Personalizada</option>
      </select>
      {livre && (
        <input ref={campo} className="campo" placeholder="Descreva a estrutura" aria-label="Descreva a estrutura" maxLength={120}
          value={texto} onChange={ev => setTexto(ev.target.value)} onBlur={fechar}
          onKeyDown={ev => { if (ev.key === "Enter") ev.currentTarget.blur(); }} />
      )}
    </div>
  );
}

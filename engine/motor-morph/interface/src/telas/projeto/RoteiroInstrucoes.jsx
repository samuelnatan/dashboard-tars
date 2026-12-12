// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlignLeft, ChevronDown, FileText, Plus, RefreshCw, Save, Sparkles } from "lucide-react";
import { configurar } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { fmt } from "./comum.js";
import RoteiroCapricho from "./RoteiroCapricho.jsx";
import RoteiroNerd from "./RoteiroNerd.jsx";

const CHIPS = ["Mais suspense", "Linguagem mais simples", "Mais datas e números", "Sem gírias"];
const MAX = 1000;

// instruções para o roteirista (campo instrucoes, como f-instr da tela atual), capricho, Motor MORPH Nerd e "escrever de novo"
export default function RoteiroInstrucoes({ p, id, aberta, aoAlternar, refBotao, desligado, ocupado, aoEscrever, aoMudou, aoLerNerd }) {
  const reduzir = useReducedMotionConfig();
  const avisar = useAvisar();
  const salvo = (p.entrada || {}).instrucoes || "";
  const [confirma, setConfirma] = useState(false);
  const [instr, setInstr] = useState(salvo);
  const [salvando, setSalvando] = useState(false);
  const arq = useRef(null);
  // instrução nova no servidor: o campo recomeça dela
  useEffect(() => { setInstr(salvo); }, [salvo]);
  const sujo = instr !== salvo;

  const acrescentar = linha => setInstr(v => { const b = v.replace(/\s*$/, ""); return ((b ? b + "\n" : "") + "• " + linha).slice(0, MAX); });
  async function lerGuia(ev) {
    const alvo = ev.target, f = alvo.files && alvo.files[0];
    if (!f) return;
    try {
      const t = (await f.text()).trim();
      setInstr(v => (v.trim() ? v.replace(/\s*$/, "") + "\n\n" + t : t).slice(0, MAX));
      avisar(`Guia "${f.name}" colocado nas instruções (até 1.000 caracteres). Salve para valer.`);
    } catch (x) { avisar("Não consegui ler o arquivo: " + x.message, "erro"); }
    finally { alvo.value = ""; }
  }
  async function salvar() {
    setSalvando(true);
    try {
      await configurar(id, { instrucoes: instr });
      avisar("Instruções salvas.");
      if (aoMudou) await aoMudou();
      return true;
    } catch (x) { avisar(x.message, "erro"); return false; }
    finally { setSalvando(false); }
  }
  // instrução mudada e não salva entra antes de escrever, senão a IA não a veria
  async function escreverJa() {
    setConfirma(false);
    if (sujo && !(await salvar())) return;
    aoEscrever();
  }

  return (
    <div className="cartao compacto instrucoes">
      <button type="button" className="instrucoes-cab" aria-expanded={aberta} aria-controls="rt-instrucoes" onClick={aoAlternar}>
        <AlignLeft className="ico" />
        <span className="instrucoes-titulo reticencias">Instruções para o roteirista e escrever de novo</span>
        <ChevronDown className="ico seta-det" />
      </button>
      <AnimatePresence initial={false}>
        {aberta && (
          <motion.div key="corpo" id="rt-instrucoes" className="rt-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="instrucoes-corpo">
              <p className="texto-p" id="rt-instr-dica">O que incluir, evitar ou enfatizar. Até 1.000 caracteres.</p>
              <textarea className="campo" maxLength={MAX} value={instr} onChange={ev => setInstr(ev.target.value)} placeholder="O que incluir, evitar ou enfatizar…"
                aria-label="Instruções para o roteirista" aria-describedby="rt-instr-dica rt-instr-conta" data-fn="ro_instrucoes_roteirista" />
              <div className="chips">
                {CHIPS.map(c => <button key={c} type="button" className="chip" onClick={() => acrescentar(c + ".")} disabled={instr.length >= MAX}><Plus className="ico" />{c}</button>)}
                <button type="button" className="chip chip-lilas" disabled aria-disabled="true"><Sparkles className="ico" />Sugerir tom com IA<span className="selo selo-breve">em breve</span></button>
              </div>
              <div className="instrucoes-pe">
                <span className="texto-p rt-conta" id="rt-instr-conta">{fmt(instr.length)} / 1.000 caracteres{sujo ? " · não salvo" : ""}</span>
                <input ref={arq} type="file" accept=".md,.txt" hidden onChange={lerGuia} />
                <button type="button" className="bt bt-pequeno" onClick={() => arq.current && arq.current.click()}><FileText className="ico ico-p" />Adicionar guia .md</button>
                <button type="button" className="bt bt-pequeno" onClick={salvar} disabled={!sujo || salvando || desligado}
                  title={sujo ? undefined : "Nada mudou desde a última vez que salvou"}>
                  <Save className="ico ico-p" />{salvando ? "Salvando…" : "Salvar as instruções"}
                </button>
              </div>

              <div className="divisor" />
              <span className="rotulo">Instruções salvas <span className="selo selo-breve">em breve</span></span>
              <div className="salvas">
                <select className="campo" disabled aria-disabled="true" aria-label="Instruções salvas"><option>Nenhuma instrução salva</option></select>
                <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">Salvar a instrução</button>
              </div>

              <div className="divisor" />
              <div className="escrever">
                <span className="rotulo">Ao escrever de novo</span>
                <RoteiroCapricho id={id} desligado={desligado} />
                <div className="escrever-pe">
                  <RoteiroNerd p={p} id={id} desligado={desligado} aoMudou={aoMudou} aoLer={aoLerNerd} />
                  {confirma ? (
                    <span className="fila" role="group" aria-label="Confirmar escrever de novo">
                      <button type="button" className="bt bt-pequeno" ref={refBotao} disabled={desligado || salvando}
                        onClick={escreverJa}>Sim, escrever de novo</button>
                      <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirma(false)}>Não</button>
                    </span>
                  ) : (
                    <button type="button" className="bt bt-pequeno" ref={refBotao} disabled={desligado} onClick={() => setConfirma(true)} data-fn="rv_escrever_de_novo">
                      <RefreshCw className="ico ico-p" />{ocupado ? "Mandando escrever…" : "Escrever de novo (usa IA)"}
                    </button>
                  )}
                </div>
                <p className="texto-p">{confirma ? "Escrever o roteiro de novo? O texto atual é substituído e a IA é usada." : "O texto atual é substituído e a IA é usada."}{sujo ? " As instruções mudadas são salvas antes." : ""}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

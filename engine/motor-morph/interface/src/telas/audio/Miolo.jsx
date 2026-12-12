// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Settings } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { iniEf, iniLeg, iniMus, lerEstado, lerMusicas, salvarLeg, salvarMus } from "./dados.js";
import Topo from "./Topo.jsx";
import Faixas from "./Faixas.jsx";
import Efeitos from "./Efeitos.jsx";
import Musica from "./Musica.jsx";
import Legenda from "./Legenda.jsx";

const ABAS = [["mix", "Mixagem", "au-mixagem"], ["leg", "Legenda", "au-legenda"]];

// leitura que pode falhar sem derrubar a tela: cada cartão mostra o próprio erro
function useLer(fn) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const ler = useCallback(async () => {
    try { const d = await fn(); setDados(d); setErro(""); return d; } catch (e) { setErro(e.message || String(e)); return null; }
  }, [fn]);
  useEffect(() => { ler(); }, [ler]);
  return [dados, erro, ler, setDados];
}

export default function Miolo({ p, id, config }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const e = p.entrada || {};
  const [mus, setMus] = useState(() => iniMus(e));
  const [leg, setLeg] = useState(() => iniLeg(e));
  const [ef, setEf] = useState(() => iniEf(e));
  const atual = useRef({ mus, leg });
  const timers = useRef({});
  const [salvo, setSalvo] = useState("");
  const [aba, setAba] = useState("mix");
  const [realce, setRealce] = useState(false);
  const refMix = useRef(null), refLeg = useRef(null), tRealce = useRef(null);
  const lerEst = useCallback(() => lerEstado(id), [id]);
  const [est, estErro, recarregarEst, setEst] = useLer(lerEst);
  const [musicas, musErro, recarregarMus] = useLer(lerMusicas);
  const bloqueado = p.estado === "rodando";
  useEffect(() => () => clearTimeout(tRealce.current), []);

  // as escolhas se salvam sozinhas, como na tela clássica; o atraso junta os passos do controle deslizante
  const agendar = useCallback((qual, fn) => {
    clearTimeout(timers.current[qual]);
    setSalvo("Salvando…");
    timers.current[qual] = setTimeout(async () => {
      try { await fn(); setSalvo("Escolhas salvas no projeto."); } catch (er) { setSalvo(""); avisar(er.message, "erro"); }
    }, 350);
  }, [avisar]);
  const mudarMus = useCallback(c => {
    const n = { ...atual.current.mus, ...c };
    atual.current.mus = n; setMus(n); agendar("mus", () => salvarMus(id, n));
  }, [agendar, id]);
  const mudarLeg = useCallback(c => {
    const n = { ...atual.current.leg, ...c };
    atual.current.leg = n; setLeg(n); agendar("leg", () => salvarLeg(id, n));
  }, [agendar, id]);
  const salvarMusAgora = useCallback(() => { clearTimeout(timers.current.mus); return salvarMus(id, atual.current.mus); }, [id]);
  const salvarLegAgora = useCallback(extra => { clearTimeout(timers.current.leg); return salvarLeg(id, atual.current.leg, extra); }, [id]);

  const escolher = k => {
    setAba(k);
    const alvo = k === "leg" ? refLeg.current : refMix.current;
    if (alvo && alvo.scrollIntoView) alvo.scrollIntoView({ behavior: reduzir ? "auto" : "smooth", block: "start" });
    if (k === "leg") {
      setRealce(true);
      clearTimeout(tRealce.current);
      tRealce.current = setTimeout(() => setRealce(false), 1400);
    }
  };

  return (
    <div className="au-col">
      <Topo p={p} id={id} />

      <LayoutGroup id="au-abas">
        <div className="abas aba-desliza" role="tablist" aria-label="Áudio e legenda">
          {ABAS.map(([k, n, alvo]) => (
            <button key={k} type="button" role="tab" id={"au-aba-" + k} aria-selected={aba === k} aria-controls={alvo}
              className={"aba" + (aba === k ? " ativo" : "")} onClick={() => escolher(k)}>
              {n}
              {aba === k && <motion.span layoutId="au-aba-risco" className="aba-risco" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
            </button>
          ))}
        </div>
      </LayoutGroup>
      <p className="texto-p au-salvo" role="status" aria-live="polite">{salvo}</p>

      <div className="au-grade">
        <div className="pilha" id="au-mixagem" role="tabpanel" aria-labelledby="au-aba-mix" ref={refMix}>
          <Faixas p={p} id={id} mus={mus} mudarMus={mudarMus} musicas={musicas} eventos={ef.eventos.length}
            salvarMusAgora={salvarMusAgora} bloqueado={bloqueado} avisar={avisar} />
          <Efeitos id={id} est={est} estErro={estErro} recarregarEst={recarregarEst} setEst={setEst} ef={ef} setEf={setEf} avisar={avisar} />
          <Musica id={id} p={p} mus={mus} mudarMus={mudarMus} musicas={musicas} musErro={musErro} recarregarMus={recarregarMus}
            est={est} config={config} avisar={avisar} />
        </div>
        <Legenda refSecao={refLeg} realce={realce} p={p} id={id} leg={leg} mudarLeg={mudarLeg} salvarLegAgora={salvarLegAgora}
          est={est} bloqueado={bloqueado} avisar={avisar} aoAbrirAba={() => escolher("leg")} />
      </div>

      <footer className="au-rodape">
        <span className="texto-p">A busca de música usa as chaves que você configurou.</span>
        <a className="au-link-p" href={hrefDe("/conexoes")}><Settings className="ico ico-p" />Configurar APIs</a>
      </footer>
    </div>
  );
}

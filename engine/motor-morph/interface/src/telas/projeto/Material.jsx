// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Info, TriangleAlert as AlertTriangle } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U, useProjeto } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { CASCATA, ITEM, MAT, fmt } from "./comum.js";
import { RITMOS, flowS, gravarMaterial, memoria, mover, tiposDe, useAcao } from "./dadosPlano.js";
import { Seg } from "./Escolha.jsx";
import PlanoCarga from "./PlanoCarga.jsx";
import "../../estilo/projeto-plano.css";

const TECLAS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];

export default function Material({ params }) {
  const id = params.id;
  const proj = useProjeto(id);
  return (
    <PlanoCarga id={id} etapa="material" proj={proj}>
      {p => <Miolo p={p} id={id} recarregar={proj.recarregar} />}
    </PlanoCarga>
  );
}

function Miolo({ p, id, recarregar }) {
  const avisar = useAvisar();
  const [ocupado, rodar] = useAcao(avisar);
  const base = tiposDe(p), chave = JSON.stringify(base), r = (p.entrada || {}).ritmo || {};
  const [atual, setAtual] = useState(base);
  const vivo = useRef(base);
  const [avisos, setAvisos] = useState(() => memoria.avisos[id] || []);
  useEffect(() => { const t = JSON.parse(chave); vivo.current = t; setAtual(t); }, [chave]);

  const salvar = mud => rodar("mat", async () => {
    const d = (await recarregar()) || p;
    const av = await gravarMaterial(id, d, mud);
    memoria.avisos[id] = av;
    setAvisos(av);
    await recarregar();
    return true;
  });
  const mexer = (k, v) => { const t = mover(base, k, v); vivo.current = t; setAtual(t); };
  // grava ao soltar o controle; se o servidor recusar, volta ao que estava salvo
  const soltar = () => {
    if (JSON.stringify(vivo.current) === chave) return;
    salvar({ tipos: vivo.current }).then(ok => { if (!ok) { vivo.current = JSON.parse(chave); setAtual(JSON.parse(chave)); } });
  };
  const ritmo = r.ritmo || "lento";

  return (
    <div className="pp-tela">
      <section className="cartao" aria-labelledby="pp-mat-tit">
        <div className="cartao-cab">
          <div>
            <span className="rotulo">5 · Material · soma sempre 100%</span>
            <h2 id="pp-mat-tit" className="titulo-secao">De que é feita cada cena</h2>
          </div>
          {ocupado === "mat" && <span className="texto-p" role="status">Salvando…</span>}
        </div>

        <motion.div className="pp-sliders" data-fn="nv_material" variants={CASCATA} initial="hidden" animate="show">
          {MAT.map(([k, n, d, c]) => (
            <motion.div key={k} variants={ITEM} className="pp-slider" style={{ "--cor": c }}>
              <label htmlFor={"pp-mat-" + k} className="pp-slider-nome">{n}<small>{d}</small></label>
              <input id={"pp-mat-" + k} type="range" min="0" max="100" step="1" value={atual[k]} aria-valuetext={`${atual[k]}% do tempo de tela`}
                onChange={ev => mexer(k, +ev.target.value)} onPointerUp={soltar} onKeyUp={ev => { if (TECLAS.includes(ev.key)) soltar(); }} />
              <output htmlFor={"pp-mat-" + k}>{atual[k]}%</output>
            </motion.div>
          ))}
        </motion.div>

        <div className="pp-barra" aria-hidden="true">
          {MAT.filter(([k]) => atual[k]).map(([k, n, , c]) => (
            <span key={k} style={{ width: atual[k] + "%", background: c, color: k === "video_gerado" ? "#fff" : undefined }} title={`${n} ${atual[k]}%`}>
              {atual[k] >= 8 ? `${n.split(" ")[0].toLowerCase()} ${atual[k]}` : ""}
            </span>
          ))}
        </div>

        <div className="pp-linhas">
          <div className="pp-linha">
            <span className="pp-linha-nome">Ritmo das trocas</span>
            <div className="pp-linha-valor" data-fn="nv_ritmo">
              <Seg nome="ritmo" rotulo="Ritmo das trocas" opcoes={RITMOS} valor={ritmo} desligado={!!ocupado} aoEscolher={v => salvar({ ritmo: v })} />
              <small className="pp-dica">{(RITMOS.find(x => x[0] === ritmo) || [])[2]}</small>
            </div>
          </div>
          <div className="pp-linha">
            <span className="pp-linha-nome">Vídeo gerado</span>
            <div className="pp-linha-valor"><strong aria-live="polite">~{fmt(flowS(atual, p))} s no vídeo · confira os créditos do gerador</strong></div>
          </div>
          <div className="pp-linha">
            <span className="pp-linha-nome">Sugestão</span>
            <div className="pp-linha-valor">
              <button type="button" className="chip em-breve" disabled aria-disabled="true"
                title="Falta construir no MOTOR MORPH: recomendar o material pela referência anexada">
                pela referência anexada<span className="selo selo-breve">em breve</span>
              </button>
            </div>
          </div>
        </div>

        {avisos.length > 0 && (
          <div className="pp-avisos" role="status">
            {avisos.map((a, i) => <p key={i} className="pp-aviso pp-aviso-ambar"><AlertTriangle className="ico ico-p" /><span>{String(a)}</span></p>)}
          </div>
        )}
        <p className="pp-aviso"><Info className="ico ico-p" />
          <span>As porcentagens valem sobre o áudio real; a barra do tempo aparece na produção, depois da voz.</span>
        </p>
      </section>

      <footer className="pp-rodape">
        <span className="texto-p">Cada escolha grava sozinha no projeto.</span>
        <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/roteiro")}>Seguir para o Roteiro<ArrowRight className="ico ico-p" /></a>
      </footer>
    </div>
  );
}

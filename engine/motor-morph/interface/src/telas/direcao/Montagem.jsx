// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Activity, Camera, Check, Info, RefreshCw } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar, U } from "../../projeto.js";
import { hrefDe } from "../../rota.js";
import { seg } from "../projeto/comum.js";
import { PM_COR, PM_DO_TIPO, PM_INTENS, PM_NOME, PM_RITMOS, calcularMontagem, custoTexto, virgula } from "./dados.js";
import EstilosMotion from "./EstilosMotion.jsx";

function Fita({ itens, sobre, D }) {
  const x = s => `${(s / D * 100).toFixed(3)}%`;
  return (
    <div className="dv-fita-bloco">
      {sobre.length > 0 && <div className="dv-trilha">{sobre.map((o, i) => <i key={i} className="dv-sob" style={{ left: x(o.ini), width: x(o.fim - o.ini) }} title={`Motion por cima · ${seg(o.ini)}`} />)}</div>}
      <div className="dv-fita" role="img" aria-label="Barra do tempo com os materiais">
        {itens.map((t, i) => <b key={i} style={{ left: x(t.ini), width: x(t.fim - t.ini), background: PM_COR[t.material] || "#777" }}
          title={`${PM_NOME[t.material] || t.material} · ${seg(t.ini)} a ${seg(t.fim)}`} />)}
      </div>
    </div>
  );
}

function Barra({ prev, cs }) {
  const avisos = (prev.avisos || []).map((a, i) => <div key={i} className="proj-aviso"><Info className="ico ico-p" /><p>{a}</p></div>);
  if (prev.sem_audio) return <div className="proj-aviso"><Info className="ico ico-p" /><p>Gere a narração (etapa Voz) antes: a barra do tempo é calculada sobre o áudio real.</p></div>;
  const pl = prev.plano, custo = custoTexto(prev.custo);
  if (!pl) return <>{avisos}</>;
  const D = pl.duracao || 1, pedido = (prev.ritmo || {}).tipos || {}, sobre = pl.sobre || [];
  const feito = cs.map(c => ({ ini: c.ini, fim: c.fim, material: c.material || PM_DO_TIPO[c.tipo_planejado] || "video_real" }));
  return (
    <div className="dv-barra">
      <p className="rotulo">Barra do tempo · {seg(D)}{pl.abertura_s ? ` · abertura intensa nos primeiros ${pl.abertura_s} s` : ""}</p>
      <Fita itens={[...(pl.takes || []), ...(pl.preto ? [{ ...pl.preto, material: "preto" }] : [])]} sobre={sobre} D={D} />
      <ul className="dv-leg">
        {Object.keys(pedido).map(k => <li key={k}><i style={{ background: PM_COR[k] }} />{PM_NOME[k] || k} <b>{virgula((pl.pct || {})[k] ?? 0)}%</b> (pedido {pedido[k]}%)</li>)}
        {sobre.length > 0 && <li><i className="dv-marca" />Motion por cima: {sobre.length}</li>}
        {pl.preto && <li><i style={{ background: "#000" }} />Tela preta {virgula((pl.preto.fim - pl.preto.ini).toFixed(1))} s</li>}
        <li>{(pl.takes || []).length} takes</li>
      </ul>
      {avisos}
      {custo && <p className={"texto-p" + (custo.erro ? " dica-erro" : "")}>{custo.texto}</p>}
      {feito.length > 0 && (
        <>
          <p className="rotulo">Storyboard preparado</p>
          <Fita itens={feito} sobre={[]} D={Math.max(D, ...feito.map(f => f.fim))} />
          <p className="texto-p">É o que vai para a mídia e o render; prepare de novo depois de mudar o plano.</p>
        </>
      )}
    </div>
  );
}

const numero = v => (v === "" ? "" : +v);

export default function Montagem({ id, p, cs, bloqueado, aoMudou, prev, aoPrev }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const e = p.entrada || {};
  const [r, setR] = useState(() => ({ ...(e.ritmo || {}) }));
  const [ocupado, setOcupado] = useState("");
  const t = r.tipos || {}, temMotion = "motion_inteiro" in t || r.sobre_min > 0;
  const mudar = mud => setR(x => ({ ...x, ...mud }));
  const ritmoAtual = PM_RITMOS.find(x => x[0] === r.ritmo);
  const resumo = Object.keys(t).length
    ? Object.entries(t).map(([k, v]) => `${PM_NOME[k] || k} ${v}%`).join(" · ") + (r.sobre_min ? ` · motion por cima ${virgula(r.sobre_min)} por minuto` : "")
    : "Ainda com as escolhas antigas: confira os materiais na etapa Material.";

  // o servidor normaliza (soma 100, limites) e recalcula a barra sobre o áudio real; aplicar grava o resultado
  const calcular = async salvar => {
    setOcupado(salvar ? "aplicar" : "recalc");
    try {
      const res = await calcularMontagem(id, r);
      const novo = res.ritmo || r;
      setR(novo); aoPrev(res);
      if (salvar) { await configurar(id, { ritmo: novo }); avisar("Plano do motion aplicado. Vale no próximo storyboard."); await aoMudou(); }
    } catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };
  const intensidade = async v => {
    setOcupado("intens");
    try { await configurar(id, { edicao_intensidade: v }); avisar("Intensidade salva."); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };

  return (
    <section className="cartao compacto" id="dv-motion" data-fn="pr_plano_motion">
      <div className="cartao-cab"><span className="rotulo">Motion por cima</span><Activity className="ico ico-p" /></div>
      <p className="texto-p">{resumo}</p>
      <div className="fila">
        <a className="texto-p" href={hrefDe("/p/" + U(id) + "/material")}>Mudar os materiais (etapa Material)</a>
        <a className="texto-p" href={hrefDe("/p/" + U(id) + "/motion")}>Trocar o estilo de motion (etapa Motion)</a>
      </div>
      <label className="dv-chave"><span>Motion sobreposto</span>
        <input type="checkbox" checked={r.sobre_min > 0} onChange={ev => mudar({ sobre_min: ev.target.checked ? (r.sobre_min || 2) : 0 })} /></label>
      {r.sobre_min > 0 && (
        <label className="dv-cg"><span className="rotulo">Entradas de motion por cima</span>
          <span className="dv-sufixo"><input className="campo" type="number" min={0.5} max={6} step={0.5} value={r.sobre_min} onChange={ev => mudar({ sobre_min: numero(ev.target.value) })} /><span>por minuto</span></span>
          <span className="texto-p">Fora dos 100%: por cima, apontando dados.</span></label>
      )}

      <div className="dv-sep" aria-hidden="true" />
      <p className="dv-lado-nome">Montagem do motion e ritmo</p>
      <p className="texto-p">O plano diz onde o motion entra, ajustado à fala e às pausas: cada corte cai no fim de uma frase ou respiro.</p>
      <div className="dv-cg"><span className="rotulo">Ritmo dos takes</span>
        <LayoutGroup id="dv-ritmo">
          <div className="segmentos seg-anim seg-quebra" role="radiogroup" aria-label="Ritmo dos takes">
            {PM_RITMOS.map(([k, n, d]) => (
              <button key={k} type="button" role="radio" aria-checked={r.ritmo === k} title={d} className={r.ritmo === k ? "ativo" : ""} onClick={() => mudar({ ritmo: k })}>
                {r.ritmo === k && <motion.span layoutId="dv-ritmo-pilula" className="seg-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                {n}
              </button>
            ))}
          </div>
        </LayoutGroup>
        <span className="texto-p">{ritmoAtual ? ritmoAtual[2] : "Ritmo atual: personalizado."}</span></div>
      {temMotion && (
        <label className="dv-cg"><span className="rotulo">Tempo máximo do motion</span>
          <span className="dv-sufixo"><input className="campo" type="number" min={1} max={30} step={0.5} value={r.motion_max_s ?? ""} onChange={ev => mudar({ motion_max_s: numero(ev.target.value) })} /><span>s</span></span></label>
      )}
      {"motion_inteiro" in t && (
        <div className="dv-cg"><span className="rotulo">Frequência do motion inteiro</span>
          <div className="dv-par">
            <select className="campo" aria-label="Contar em" value={r.freq_modo === "ciclos" ? "ciclos" : "segundos"}
              onChange={ev => mudar({ freq_modo: ev.target.value, freq_n: ev.target.value === "ciclos" ? 2 : 20 })}>
              <option value="segundos">a cada N segundos</option><option value="ciclos">a cada N ciclos</option>
            </select>
            <input className="campo" type="number" min={1} max={300} step={1} aria-label="N" value={r.freq_n ?? ""} onChange={ev => mudar({ freq_n: numero(ev.target.value) })} />
          </div>
          {r.freq_modo === "ciclos" && <span className="texto-p">Um ciclo é um take de cada material, terminando no motion.</span>}</div>
      )}
      <label className="dv-chave"><span>Abertura mais intensa</span>
        <input type="checkbox" checked={r.abertura_s > 0} onChange={ev => mudar({ abertura_s: ev.target.checked ? (r.abertura_s || 60) : 0 })} /></label>
      <p className="texto-p">Mais motion e cortes mais rápidos no começo, para prender a pessoa; o resto do vídeo compensa.</p>
      {r.abertura_s > 0 && (
        <label className="dv-cg"><span className="rotulo">Duração da abertura</span>
          <span className="dv-sufixo"><span>primeiros</span><input className="campo" type="number" min={30} max={120} step={5} value={r.abertura_s} onChange={ev => mudar({ abertura_s: numero(ev.target.value) })} /><span>s</span></span></label>
      )}
      {temMotion && (
        <label className="dv-cg"><span className="rotulo">Intensidade do estilo na filmagem</span>
          <select className="campo" value={e.edicao_intensidade || "media"} disabled={bloqueado || !!ocupado} onChange={ev => intensidade(ev.target.value)}>
            {PM_INTENS.map(([k, n, d]) => <option key={k} value={k}>{n}: {d}</option>)}
          </select></label>
      )}
      <div className="fila">
        <button type="button" className="bt bt-pequeno" onClick={() => calcular(false)} disabled={!!ocupado}>
          <RefreshCw className="ico ico-p" />{ocupado === "recalc" ? "Calculando…" : "Recalcular plano"}</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => calcular(true)} disabled={bloqueado || !!ocupado}>
          <Check className="ico ico-p" />{ocupado === "aplicar" ? "Aplicando…" : "Aplicar"}</button>
      </div>
      <div aria-live="polite">{prev ? <Barra prev={prev} cs={cs} /> : <p className="texto-p">Clique em Recalcular plano para ver a barra do tempo. Não gera imagem nem gasta crédito.</p>}</div>
      {temMotion && <EstilosMotion id={id} p={p} bloqueado={bloqueado} aoMudou={aoMudou} />}

      <div className="dv-sep" aria-hidden="true" />
      <div data-fn="nv_camera">
        <p className="rotulo">Câmera do vídeo</p>
        <div className="dv-opcoes-cam">
          <span className="dv-linha-opcao"><span className="ponto" />Câmera estática (sem custo extra)</span>
          <span className="dv-linha-opcao apagada"><Camera className="ico ico-p" />Câmera dinâmica não disponível</span>
        </div>
        <a className="texto-p" href={hrefDe("/p/" + U(id) + "/motion")}>Escolher a câmera na etapa Motion</a>
      </div>
    </section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { ArrowRight, Check, Lightbulb, TriangleAlert, Zap } from "lucide-react";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { TAMANHOS } from "./dados.js";
import Extra from "./Extra.jsx";
import Figura from "./Figura.jsx";

const NOTA_ICO = { "": Lightbulb, atencao: TriangleAlert, turbo: Zap, ok: Check };
const NOTA_CLASSE = { atencao: " gu-atencao", turbo: " gu-turbo" };
const TURBO = <span className="selo selo-turbo">⚡ MOTOR MORPH TURBO</span>;
const PRO = <span className="selo">só na versão Pro</span>;
// área que esta versão pode não ter (lista de /api/beta/cortes): { pro } ganha o selo, { some } sai, { so } só aparece sem ela
const vale = f => !f || !(estaFora(f.some) || (f.so && !estaFora(f.so)));

// "**x**" vira negrito sem passar HTML cru para a tela
export const rico = texto => String(texto).split("**").map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));

function Funcao({ item }) {
  const [b, s, marca] = item;
  if (!vale(marca)) return null;
  const breve = marca === "breve";
  return (
    <div className={breve ? "gu-funcao em-breve" : "gu-funcao"} aria-disabled={breve ? "true" : undefined}>
      <b>{b}</b><small>{s}</small>
      {breve && <span className="selo selo-breve">em breve</span>}
      {marca === "turbo" && (estaFora("turbo") ? PRO : TURBO)}
      {estaFora(marca?.pro) && PRO}
    </div>
  );
}

function Bloco({ b }) {
  if (!vale(b.fora)) return null;
  if (b.t === "h3") return <h3 id={b.id}>{b.texto}</h3>;
  if (b.t === "p") return <p>{rico(b.texto)}{estaFora(b.fora?.pro) && <> {PRO}</>}</p>;
  if (b.t === "passos") return <ol className="gu-passos">{b.itens.map((t, i) => <li key={i}><span>{rico(t)}</span></li>)}</ol>;
  if (b.t === "funcoes") return (
    <div className="gu-funcoes">
      {b.itens.map(it => <Funcao key={it[0]} item={it} />)}
      {b.extra && <Extra qual={b.extra} />}
    </div>
  );
  if (b.t === "figura") return <Figura tipo={b.tipo} legenda={b.legenda} />;
  if (b.t === "nota") {
    const Ico = NOTA_ICO[b.tipo] || Lightbulb;
    return (
      <div className={"gu-nota" + (NOTA_CLASSE[b.tipo] || "")}>
        <Ico className="ico" />
        <div><strong>{b.titulo}</strong>{rico(b.texto)}{b.turbo && <><br />{estaFora("turbo") ? PRO : TURBO}</>}</div>
      </div>
    );
  }
  if (b.t === "tabela") return (
    <div className="gu-tabela-box">
      <table className="tabela">
        <colgroup><col style={{ width: "28%" }} /><col style={{ width: "30%" }} /><col style={{ width: "42%" }} /></colgroup>
        <thead><tr><th>Caracteres</th><th>Duração</th><th>Bom para</th></tr></thead>
        <tbody>{TAMANHOS.map(l => <tr key={l[0]}>{l.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
  if (b.t === "perguntas") return (
    <div className="gu-perguntas">
      {b.itens.map(([t, texto], i) => (
        <details className="gu-pergunta" key={t} open={i === 0 || undefined}>
          <summary><TriangleAlert className="ico" /><span>{t}</span></summary>
          <div><p>{rico(texto)}</p></div>
        </details>
      ))}
    </div>
  );
  return null;
}

export default function Capitulo({ c, n, escondido, atraso, reduz }) {
  const Ico = c.ico;
  return (
    <motion.section className="cartao gu-cap" id={c.id} data-fn={c["data-fn"]} aria-labelledby={"t-" + c.id} hidden={escondido}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={reduz ? { duration: 0 } : { duration: 0.35, delay: atraso }}>
      <div className="gu-cap-cab">
        <span className="gu-cap-ico"><Ico className="ico" /></span>
        <div className="reticencias">
          <span className="rotulo">Capítulo {n} · {c.grupo}</span>
          <h2 id={"t-" + c.id} tabIndex={-1}>{c.titulo}</h2>
        </div>
        {c.paga && <span className="selo">Só na Pro</span>}
        {c.tela && <a className="bt bt-pequeno bt-fantasma" href={hrefDe(c.tela[0])}>{c.tela[1]}<ArrowRight className="ico ico-p" /></a>}
      </div>
      {c.intro ? <p>{c.intro}</p> : (
        <div className="gu-resumo">
          <div><span className="rotulo">O que faz</span><p>{rico(c.faz)}</p></div>
          <div><span className="rotulo">Quando usar</span><p>{rico(c.quando)}</p></div>
        </div>
      )}
      {c.blocos.map((b, i) => <Bloco key={i} b={b} />)}
    </motion.section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { ChevronDown, ExternalLink, KeyRound, LogIn, Plug, RefreshCw, SlidersHorizontal } from "lucide-react";
import { ROT_T } from "./servicos.js";

// mesma regra da pílula da tela atual
function estado(s, C, T) {
  const r = (s.testes || []).map(t => T[t]).filter(Boolean);
  if (r.includes("testando")) return ["testando…", ""];
  if (r.length) {
    const ok = r.every(x => x.ok);
    const txt = s.testes.length > 1 ? s.testes.map(t => `${ROT_T[t]} ${T[t] ? (T[t].ok ? "✓" : "✗") : "?"}`).join(" · ") : ok ? "validado" : s.pendente ? "pendente" : "falhou";
    return [txt, ok ? "selo-ok" : "selo-atraso"];
  }
  if (s.pendente) return ["pendente", "selo-atraso"];
  if (s.chave && !C[s.chave]) return [s.opcional ? "chave opcional" : "falta a chave", "selo-breve"];  // "não precisa de chave" é outra coisa (servicos.js)
  return [s.chave ? "chave guardada" : "não testado", "selo-breve"];
}

function ultimo(s, T) {
  const r = (s.testes || []).map(t => T[t]).filter(x => x && x !== "testando");
  if (!r.length) return s.pendente || s.falta ? "—" : "nunca testado nesta sessão";
  return `hoje ${r[0].quando} · ${r.map(x => x.msg).join(" · ")}`;
}

export default function Servico({ s, i = 0, config: C, testes: T, acoes }) {
  const [txt, cor] = estado(s, C, T);
  const testando = (s.testes || []).some(t => T[t] === "testando");
  const temChave = !!(s.chave && C[s.chave]);
  const q = s.q + (s.chave ? ` · ${temChave ? "chave guardada" : s.opcional ? "chave opcional" : "falta a chave"}` : "")
    + (s.id === "youtube" ? ` · ${C.youtube ? (C.youtube_modo === "fair_use" ? "uso justo" : "só Creative Commons") : "desligado nas cenas"}` : "");
  const ult = ultimo(s, T);
  const Icone = s.chave ? KeyRound : Plug;
  return (
    <motion.details className="chave-linha" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(i, 10) * 0.04, ease: [0.2, 0.7, 0.2, 1] }}>
      <summary>
        <span className="chave-info">
          <span className="tile" aria-hidden="true"><Icone className="ico" /></span>
          <span className="chave-nome"><strong className="reticencias">{s.nome}</strong><span className="texto-p reticencias" title={q}>{q}</span></span>
        </span>
        <span className="chave-custo reticencias" title={ult}>{ult}</span>
        <span className="chave-estado"><span className={`selo ${cor}`}>{txt}</span></span>
        <span className="chave-ajustar">Ajustar <ChevronDown className="ico" /></span>
      </summary>
      <div className="chave-editor">
        <span className="texto-p cx-ultimo">{ult}</span>
        <div className="fila">
          {s.site && <a className="bt bt-fantasma bt-pequeno" href={s.site} target="_blank" rel="noopener noreferrer"><ExternalLink className="ico ico-p" />Abrir o site</a>}
          {s.chave ? (
            <button type="button" className="bt bt-pequeno" onClick={() => acoes.chave(s)}><KeyRound className="ico ico-p" />{temChave ? "Trocar chave" : "Colar chave"}</button>
          ) : s.extra ? (
            <button type="button" className="bt bt-pequeno" onClick={() => acoes.chave(s)}><SlidersHorizontal className="ico ico-p" />Ajustar</button>
          ) : null}
          {s.entrar && (s.id === "flow"
            ? <button type="button" className="bt bt-pequeno" onClick={() => acoes.entrar(s)} data-fn="cx_entrar_flow"><LogIn className="ico ico-p" />Entrar no Flow</button>
            : <button type="button" className="bt bt-pequeno" onClick={() => acoes.entrar(s)} data-fn="cx_entrar_chatgpt"><LogIn className="ico ico-p" />Entrar no ChatGPT</button>)}
          {s.testes && (!s.chave || temChave) && (
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => acoes.testar(s)} disabled={testando}>
              <RefreshCw className="ico ico-p" />{testando ? "Testando…" : (s.rot || "⟳ Testar").replace("⟳ ", "")}
            </button>
          )}
          {s.falta && !s.testes && (
            <>
              <button type="button" className="bt bt-fantasma bt-pequeno" disabled title={`Falta construir: ${s.falta}`}>Testar</button>
              <span className="texto-p">Falta construir: {s.falta}</span>
            </>
          )}
        </div>
      </div>
    </motion.details>
  );
}

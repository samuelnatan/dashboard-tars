// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { CircleHelp, Info, Search, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { MAIS_BUSCADOS, normal } from "./dados.js";
import { CAP_A } from "./cap-a.js";
import { CAP_B } from "./cap-b.js";
import { CAP_C } from "./cap-c.js";
import { NOVOS } from "./cap-d.js";
import Capitulo from "./Capitulo.jsx";
import Lado from "./Lado.jsx";
import Procurar from "./Procurar.jsx";
import "../../estilo/guia.css";

// capítulos das funções que não vêm em toda versão: o arquivo só existe na versão que as traz
const PAGOS = Object.values(import.meta.glob("../shorts/guia-pagos.js", { eager: true }))[0]?.CAP_PAGOS || {};
const CAPITULOS = [...CAP_A, ...CAP_B, ...CAP_C].flatMap(c => [...(PAGOS[c.id] || []), ...(NOVOS[c.id] || []), c]);
const CHAVE_FAIXA = "motor_morph.faixa.guia";

function faixaAberta() {
  try { return localStorage.getItem(CHAVE_FAIXA) !== "fechada"; } catch { return true; }
}

export default function Guia({ query }) {
  const reduz = useReducedMotionConfig();
  const artigo = useRef(null);
  const campo = useRef(null);
  const textos = useRef({});
  const [lido, setLido] = useState(false);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(CAPITULOS[0].id);
  const [alvo, setAlvo] = useState(null);
  const [faixa, setFaixa] = useState(faixaAberta);
  const [procurando, setProcurando] = useState(false);
  const capPedido = query && query.get ? query.get("cap") : null;

  // a busca procura no texto que está na tela, como o protótipo
  useEffect(() => {
    artigo.current.querySelectorAll(".gu-cap").forEach(s => { textos.current[s.id] = normal(s.textContent); });
    setLido(true);
  }, []);

  const q = normal(busca.trim());
  const achados = useMemo(
    () => new Set(CAPITULOS.filter(c => !q || (textos.current[c.id] || "").includes(q)).map(c => c.id)),
    [q, lido],
  );

  // "Ver no guia" de outra tela chega como /guia?cap=<capítulo>
  useEffect(() => { if (capPedido) setAlvo(capPedido); }, [capPedido]);

  useEffect(() => {
    if (!alvo) return;
    const el = document.getElementById(alvo);
    const sec = el && el.closest(".gu-cap");
    if (!el) { setAlvo(null); return; }
    // capítulo escondido pela busca: limpa e tenta de novo depois de aparecer
    if (sec && sec.hidden) { setBusca(""); return; }
    el.scrollIntoView({ behavior: reduz ? "auto" : "smooth", block: "start" });
    if (sec) { setAtivo(sec.id); const h = sec.querySelector("h2"); if (h) h.focus({ preventScroll: true }); }
    setAlvo(null);
  }, [alvo, achados, reduz]);

  // marca no índice o capítulo que está no alto da tela
  useEffect(() => {
    const vis = new Map();
    const io = new IntersectionObserver(es => {
      es.forEach(e => vis.set(e.target.id, e.isIntersecting));
      const primeiro = CAPITULOS.find(c => vis.get(c.id));
      if (primeiro) setAtivo(primeiro.id);
    }, { rootMargin: "-10% 0px -60% 0px" });
    artigo.current.querySelectorAll(".gu-cap").forEach(s => io.observe(s));
    return () => io.disconnect();
  }, []);

  // abrir e destacar as perguntas comuns que batem com a busca
  useEffect(() => {
    if (!q) return;
    artigo.current.querySelectorAll(".gu-cap:not([hidden]) details.gu-pergunta").forEach(d => {
      if (normal(d.textContent).includes(q)) d.open = true;
    });
  }, [q]);

  useEffect(() => {
    const tecla = ev => {
      // Ctrl K é do casco (Procurar tudo): aqui não se repete, senão abriam duas buscas juntas
      if (ev.key === "Escape" && document.activeElement === campo.current && campo.current.value) setBusca("");
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  const mudarFaixa = ver => {
    setFaixa(ver);
    try { localStorage.setItem(CHAVE_FAIXA, ver ? "aberta" : "fechada"); } catch { /* sem armazenamento: só não lembra */ }
  };

  const escolherBusca = termo => { setBusca(termo); if (campo.current) campo.current.focus(); };
  const anda = reduz ? { duration: 0 } : { duration: 0.3, ease: [0.2, 0.7, 0.2, 1] };
  const desliza = reduz ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 };
  const info = q ? `${achados.size} ${achados.size === 1 ? "capítulo fala de" : "capítulos falam de"} “${busca.trim()}”` : "";

  const nav = [];
  let grupo = null;
  CAPITULOS.forEach(c => {
    if (c.grupo !== grupo) { grupo = c.grupo; nav.push(<li key={"g-" + grupo} className="gu-grupo rotulo">{grupo}</li>); }
    const Ico = c.ico;
    const at = ativo === c.id;
    nav.push(
      <li key={c.id} className={achados.has(c.id) ? undefined : "gu-sem"}>
        <a href={hrefDe("/guia?cap=" + c.id)} className={at ? "menu-item gu-ativo" : "menu-item"} aria-current={at ? "location" : undefined}
          onClick={ev => { ev.preventDefault(); setAlvo(c.id); }}>
          {at && <motion.span layoutId="gu-cap-ativo" className="pilula" transition={desliza} />}
          <Ico className="ico" /><span className="seg-texto">{c.titulo}</span>
        </a>
      </li>,
    );
  });

  return (
    <div className="gu-guia">
      <header className="topo-tela gu-topo">
        <div>
          <div className="gu-titulo-linha">
            <h1 className="titulo-cursivo">Guia do usuário</h1>
            <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-controls="gu-faixa" aria-expanded={faixa}
              aria-label="O que esta tela faz" title="O que esta tela faz" onClick={() => mudarFaixa(!faixa)}>
              <CircleHelp className="ico" />
            </button>
          </div>
          <p className="subtitulo">Um capítulo por painel: o que ele faz, quando usar, o passo a passo e os cuidados.</p>
        </div>

        <div className="gu-busca-area">
          <label className="gu-busca" htmlFor="gu-busca-campo">
            <Search className="ico" />
            <input ref={campo} type="search" id="gu-busca-campo" value={busca} onChange={e => setBusca(e.target.value)}
              placeholder="Buscar no guia… ex.: trocar a voz" autoComplete="off" aria-label="Buscar no guia" />
          </label>
          <div className="gu-sugestoes">
            <span className="rotulo">Mais buscados</span>
            <div className="chips">
              {MAIS_BUSCADOS.map(([texto, termo]) => (
                <button type="button" key={termo} className={q === normal(termo) ? "chip ativo" : "chip"} onClick={() => escolherBusca(termo)}>{texto}</button>
              ))}
            </div>
          </div>
          <div className="gu-busca-pe">
            <p className="gu-busca-info" aria-live="polite">{info}</p>
            <button type="button" className="bt bt-pequeno bt-fantasma" title="Procurar tudo" onClick={() => setProcurando(true)}>
              Procurar tudo <kbd>Ctrl</kbd><kbd>K</kbd>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div key="faixa" id="gu-faixa" className="gu-faixa-caixa" transition={anda}
            initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <div className="gu-faixa">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> reúne um capítulo para cada painel do MOTOR MORPH. Use a busca, os capítulos ao lado ou o Procurar tudo (Ctrl K). Em qualquer painel, “Ver no guia” abre o capítulo certo aqui.</p>
              <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="Fechar esta explicação" title="Fechar esta explicação" onClick={() => mudarFaixa(false)}>
                <X className="ico ico-p" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="gu-grade">
        <nav className="gu-nav" aria-label="Capítulos do guia">
          <ul className="gu-capitulos">{nav}</ul>
          <p className="gu-versao">Guia do MOTOR MORPH · {CAPITULOS.length} capítulos, um por painel.</p>
        </nav>

        <div className="gu-artigo" ref={artigo}>
          {CAPITULOS.map((c, i) => (
            <Capitulo key={c.id} c={c} n={i + 1} escondido={!achados.has(c.id)} atraso={i * 0.04} reduz={reduz} />
          ))}
          {achados.size === 0 && (
            <div className="vazio" role="status">
              <span className="vazio-ico"><Search className="ico" /></span>
              <h3>Nada encontrado</h3>
              <p>Tente outra palavra, ou limpe a busca para ver o guia inteiro.</p>
              <div className="fila gu-centro">
                <button type="button" className="bt bt-pequeno" onClick={() => escolherBusca("")}>Limpar a busca</button>
                <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true">
                  Falar com a Motor MORPH <span className="selo selo-breve">em breve</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <Lado />
      </div>

      {procurando && (
        <Procurar capitulos={CAPITULOS} aoFechar={() => setProcurando(false)}
          aoIr={id => { setProcurando(false); setAlvo(id); }} />
      )}
    </div>
  );
}

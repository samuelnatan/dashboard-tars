// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import Cartao from "./Cartao.jsx";

const MODOS = [["arco", "Arco"], ["fileira", "Fileira"], ["grade", "Grade"]];
const NO_ARCO = 10;
const PASSO = 3500;
const LONGE = 4;
const MOLA = { type: "spring", stiffness: 210, damping: 28, mass: 0.9 };
const CURVA = [0.2, 0.7, 0.2, 1];
const INSTANTE = { duration: 0 };
const fmt = n => Number(n || 0).toLocaleString("pt-BR");
// escalonado curto e com teto: cem cartões não podem demorar a chegar
const atraso = i => Math.min(i * 0.014, 0.3);
const porTeclado = el => { try { return el.matches(":focus-visible"); } catch { return true; } };

// distância com sinal até o cartão em foco, dando a volta no arco
function distancia(i, foco, n) {
  let d = (((i - foco) % n) + n) % n;
  if (d > n / 2) d -= n;
  return d;
}

function noArco(d) {
  const a = Math.abs(d);
  return {
    x: d * 150, z: -a * 140, rotateY: d * 20,
    opacity: a > LONGE ? 0 : 1 - a * 0.17,
    filter: `blur(${Math.min(a * 1.1, 4)}px)`,
  };
}

// os favoritos primeiro (na ordem da lista), completando com os primeiros
function escolherArco(itens, favs) {
  const f = itens.filter(e => favs.includes(e.id));
  return f.concat(itens.filter(e => !favs.includes(e.id))).slice(0, NO_ARCO);
}

function Arco({ itens, comum, aoEscolher, rodape }) {
  const [foco, setFoco] = useState(0);
  const [sobre, setSobre] = useState(false);
  const [teclado, setTeclado] = useState(false);
  const palco = useRef(null);
  const inicio = useRef(null);
  const arrastou = useRef(false);
  const n = itens.length;
  const f = n ? foco % n : 0;
  const girar = useCallback(p => setFoco(v => (n > 1 ? (((v + p) % n) + n) % n : 0)), [n]);

  // gira sozinho só quando ninguém está mexendo na galeria
  useEffect(() => {
    if (sobre || teclado || n < 2) return undefined;
    const id = setInterval(() => girar(1), PASSO);
    return () => clearInterval(id);
  }, [sobre, teclado, n, girar]);

  // a roda precisa de ouvinte não passivo para não rolar a página junto
  useEffect(() => {
    const el = palco.current;
    if (!el) return undefined;
    let ultimo = 0;
    const roda = ev => {
      const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (Math.abs(d) < 4) return;
      ev.preventDefault();
      const agora = Date.now();
      if (agora - ultimo < 280) return;
      ultimo = agora;
      girar(d > 0 ? 1 : -1);
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [girar]);

  // quem gira pelo teclado continua com o foco no cartão da frente
  useEffect(() => {
    const el = palco.current, ativo = document.activeElement;
    if (!el || !ativo || !el.contains(ativo)) return;
    const b = el.querySelector('[data-foco="sim"] .estilo-escolher');
    if (b && b !== ativo) b.focus({ preventScroll: true });
  }, [f]);

  return (
    <div className="arco" onMouseEnter={() => setSobre(true)} onMouseLeave={() => { setSobre(false); inicio.current = null; }}
      onFocus={ev => setTeclado(porTeclado(ev.target))} onBlur={ev => { if (!ev.currentTarget.contains(ev.relatedTarget)) setTeclado(false); }}>
      <div ref={palco} className="arco-palco" role="group" aria-roledescription="arco" aria-label="Estilos em arco. Use as setas para girar."
        onKeyDown={ev => {
          if (ev.key === "ArrowRight") { ev.preventDefault(); girar(1); }
          else if (ev.key === "ArrowLeft") { ev.preventDefault(); girar(-1); }
        }}
        onPointerDown={ev => { inicio.current = ev.clientX; arrastou.current = false; }}
        onPointerUp={ev => {
          if (inicio.current == null) return;
          const dx = ev.clientX - inicio.current;
          inicio.current = null;
          if (Math.abs(dx) < 30) return;
          arrastou.current = true;
          girar((dx < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(dx) / 140)));
        }}>
        {itens.map((e, i) => {
          const d = distancia(i, f, n), a = Math.abs(d);
          return (
            <Cartao key={e.id} {...comum(e)} className="no-arco" data-foco={d === 0 ? "sim" : undefined} focavel={d === 0} tocar={d === 0}
              animate={noArco(d)} style={{ zIndex: 20 - a, pointerEvents: a > LONGE ? "none" : undefined }}
              transition={{ ...MOLA, opacity: { duration: 0.4 }, filter: { duration: 0.4 }, layout: { ...MOLA, delay: atraso(i) } }}
              aoEscolher={() => {
                if (arrastou.current) { arrastou.current = false; return; }
                setFoco(i);
                aoEscolher(e.id);
              }} />
          );
        })}
      </div>
      {rodape}
    </div>
  );
}

export default function Galeria({ itens, favs, capas, selId, aoEscolher, aoFav, frase }) {
  const reduz = useReducedMotionConfig();
  const [modo, setModo] = useState("arco");
  const antes = useRef(new Set());
  const arco = modo === "arco" ? escolherArco(itens, favs) : null;
  const mostrados = arco || itens;
  // quem já estava na tela voa (layoutId); quem chega agora entra com opacidade
  useEffect(() => { antes.current = new Set(mostrados.map(e => e.id)); });

  const comum = e => ({
    e, capa: capas[e.id] || {}, fav: favs.includes(e.id), sel: e.id === selId, aoFav: () => aoFav(e.id),
    initial: antes.current.has(e.id) ? false : { opacity: 0 },
  });
  const tr = i => (reduz ? INSTANTE : { layout: { ...MOLA, delay: atraso(i) }, opacity: { duration: 0.35, delay: atraso(i) } });
  const plano = (lista, classe) => lista.map((e, i) => (
    <Cartao key={e.id} {...comum(e)} className={classe} animate={{ opacity: 1 }} transition={tr(i)}
      tocar={e.id === selId} aoEscolher={() => aoEscolher(e.id)} />
  ));
  const verTodos = (
    <div className="galeria-pe">
      <button type="button" className="bt" onClick={() => setModo("grade")} data-fn="es_galeria_animada">Ver todos os {fmt(itens.length)} estilos</button>
    </div>
  );

  let corpo;
  if (!itens.length) corpo = <p className="sem-resultado">Nenhum estilo com esse filtro.</p>;
  else if (modo === "arco" && !reduz) corpo = <Arco itens={arco} comum={comum} aoEscolher={aoEscolher} rodape={verTodos} />;
  else if (modo === "grade") corpo = <div className="grade-estilos">{plano(itens, "na-grade")}</div>;
  else corpo = <><motion.div className="fileira" layoutScroll>{plano(mostrados, "na-fileira")}</motion.div>{modo === "arco" && verTodos}</>;

  return (
    <LayoutGroup id="estilos-galeria">
      <section className="galeria-v" aria-label="Galeria da Biblioteca de motion">
        <div className="galeria-topo">
          <div className="segmentos seg-pilula" role="group" aria-label="Jeito de ver a galeria" data-fn="es_galeria_animada">
            {MODOS.map(([k, t]) => (
              <button key={k} type="button" className={modo === k ? "ativo" : ""} aria-pressed={modo === k} onClick={() => setModo(k)}
                title={k === "arco" && reduz ? "Com menos movimento ligado, o arco vira uma fileira" : undefined}>
                {modo === k && <motion.span className="pilula" layoutId="estilos-modo-pilula" transition={reduz ? INSTANTE : { duration: 0.35, ease: CURVA }} />}
                <span className="seg-texto">{t}</span>
              </button>
            ))}
          </div>
          <span className="texto-p">
            {modo === "arco" && !reduz ? "Setas, roda do mouse ou arrastar giram o arco." : `${fmt(mostrados.length)} ${mostrados.length === 1 ? "estilo" : "estilos"}`}
          </span>
        </div>
        <div className="galeria-corpo">
          <div className="galeria-titulo" aria-hidden="true">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={frase} initial={{ opacity: 0, filter: "blur(12px)" }} animate={{ opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(12px)" }} transition={reduz ? INSTANTE : { duration: 0.4, ease: CURVA }}>
                <p className="titulo-cursivo">{frase}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          {corpo}
        </div>
      </section>
    </LayoutGroup>
  );
}

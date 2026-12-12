// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import { ALT_MAX, ALT_MIN, PPQ_MAX, VELS, editavel, linhaApi, noPrograma, pronto, qpsDe, reprovarBloco, seqDe, totalDe } from "./dados.js";
import { zoom as zoomRegra } from "./regras.js";
import { useLinha } from "./useLinha.js";
import { useTocador } from "./useTocador.js";
import Ferramentas from "./Ferramentas.jsx";
import Propostas from "./Propostas.jsx";
import Previa from "./Previa.jsx";
import Lado from "./Lado.jsx";
import LtCab from "./LtCab.jsx";
import Nomes from "./Nomes.jsx";
import Pistas from "./Pistas.jsx";
import { MenuClipe, MenuTrilha } from "./Menus.jsx";
import { JanelaAtalhos, JanelaNovaTrilha, JanelaPrevia, JanelaQuadros, JanelaRefazerBloco } from "./Janelas.jsx";

const lerAlto = id => { try { return +localStorage.getItem("lt-alto-" + id) || 330; } catch (er) { return 330; } };
const guardarAlto = (id, v) => { try { localStorage.setItem("lt-alto-" + id, String(Math.round(v))); } catch (er) { /* sem armazenamento: vale só agora */ } };
const LEGENDA = [["t-video", "vídeo real"], ["t-foto", "foto real"], ["t-ia", "imagem gerada"], ["lt-lg-mot", "motion"], ["lt-lg-ger", "sendo feito agora"],
  ["lt-lg-fila", "na fila"], ["lt-lg-esp", "esperando você"]];

export default function Editor({ id, aoMudarProducao, aoAbrir }) {
  const avisar = useAvisar();
  const L = useLinha(id, avisar);
  const { e, eRef } = L;
  const T = useTocador(id, eRef);
  const [sel, setSel] = useState(() => new Set());
  const [prim, setPrim] = useState(null);
  const [mot, setMot] = useState(null);
  const [bloco, setBloco] = useState(null);
  const [ferr, setFerr] = useState("sel");
  const [ima, setIma] = useState(true);
  const [alt, setAlt] = useState(40);
  const [ppq, setPpq] = useState(0);
  const [leg, setLeg] = useState(true);
  const [seg, setSeg] = useState(false);
  const [aba, setAba] = useState("props");
  const [janela, setJanela] = useState(null);
  const [menu, setMenu] = useState(null);
  const [renomeando, setRenomeando] = useState(null);
  const [destaque, setDestaque] = useState(0);
  const [alto, setAlto] = useState(() => lerAlto(id));
  const gestoRef = useRef(false), rolPend = useRef(null), quadroRef = useRef(null), retRef = useRef(null), rotRef = useRef(null);
  const teclaRef = useRef(null), acoes = useRef({}), raizRef = useRef(null), dentro = useRef(true);
  const { roloRef, ppqRef, pintar, prever, velRef } = T;

  const ppqMin = useCallback(() => {
    const r = roloRef.current;
    return Math.max(0.005, ((r ? r.clientWidth : 1000) - 20) / Math.max(totalDe(eRef.current), 1));
  }, [roloRef, eRef]);

  // a seleção segue o que existe depois de cada leitura
  useEffect(() => {
    if (!e) return;
    const seq = seqDe(e), tem = cid => seq.clipes.some(c => c.id === cid);
    setSel(s => { const n = new Set([...s].filter(tem)); return n.size === s.size ? s : n; });
    setPrim(pp => (pp && !tem(pp) ? null : pp));
    prever();
  }, [e, prever]);
  useLayoutEffect(() => { if (e && !ppq) setPpq(ppqMin()); }, [e, ppq, ppqMin]);
  const abriu = useRef(false);
  useEffect(() => {
    if (!e || abriu.current || !aoAbrir) return;
    abriu.current = true;
    requestAnimationFrame(aoAbrir);  // depois de a linha ocupar a altura dela
  }, [e, aoAbrir]);
  useLayoutEffect(() => {
    ppqRef.current = ppq;
    if (rolPend.current != null && roloRef.current) { roloRef.current.scrollLeft = rolPend.current; rolPend.current = null; }
    pintar(false);
  }, [ppq, e, alt, leg, ppqRef, roloRef, pintar]);
  // clipes ainda sendo feitos: relê sozinho (fora de gesto e de reprodução)
  useEffect(() => {
    const t = setInterval(() => {
      const d = eRef.current;
      if (!d || document.hidden || gestoRef.current || velRef.current || seqDe(d).clipes.every(pronto)) return;
      L.carregar();
    }, 5000);
    return () => clearInterval(t);
  }, [eRef, velRef, L.carregar]);
  useEffect(() => {
    const ouvir = ev => { if (teclaRef.current) teclaRef.current(ev); };
    // a conversa fica ao lado: clicar nela devolve as teclas à página (Ctrl+A, Delete, Ctrl+Z não mexem nos clipes)
    const ver = ev => { dentro.current = !!(raizRef.current && raizRef.current.contains(ev.target)); };
    document.addEventListener("keydown", ouvir);
    document.addEventListener("pointerdown", ver, true);
    return () => { document.removeEventListener("keydown", ouvir); document.removeEventListener("pointerdown", ver, true); };
  }, []);

  if (!e) {
    return L.erro ? (
      <div className="proj-aviso erro proj-erro" role="alert">
        <p>Não consegui abrir a linha do tempo: {L.erro}</p>
        <button type="button" className="bt bt-pequeno" onClick={L.carregar}>Tentar de novo</button>
      </div>
    ) : <p className="texto-p" role="status">Abrindo a linha do tempo…</p>;
  }

  const seq = seqDe(e), qps = qpsDe(e), total = totalDe(e), ed = editavel(e);
  const clipe = cid => seq.clipes.find(c => c.id === cid);
  const ppqAgora = () => ppqRef.current || ppqMin();
  const fazer = async (nome, args) => {
    const r = await L.op(nome, args), novo = r && r.resultado && r.resultado.novo;
    if (novo) { setSel(new Set([novo])); setPrim(novo); }
    return r;
  };
  const zoomPara = (n, xp) => {
    const r = roloRef.current; if (!r) return;
    const atual = ppqAgora(), x0 = xp ?? T.agRef.current * atual - r.scrollLeft;
    const z = zoomRegra(atual, r.scrollLeft, x0, n / atual, ppqMin(), PPQ_MAX);
    if (z.ppq === ppq) { r.scrollLeft = z.rol; return; }
    rolPend.current = z.rol; setPpq(z.ppq);
  };
  const caber = () => { rolPend.current = 0; setPpq(ppqMin()); };
  const irAgulha = () => { const r = roloRef.current; if (r) r.scrollLeft = T.agRef.current * ppqAgora() - r.clientWidth * 0.4; };
  const destacar = () => setDestaque(n => n + 1);
  const selecionar = (s, p) => { setSel(s); setPrim(p); setMot(null); setBloco(null); };
  const escolherPeca = (k, mi) => {
    const pc = e.pecas || {}, m = mi != null ? (pc.motions || [])[mi] : null, b = k != null ? (pc.blocos || []).find(y => y.k === k) : null;
    setBloco(k); setMot(m ? m.i : null); setPrim(null);
    setSel(new Set(k != null ? seq.clipes.filter(c => (c.origem || {}).bloco === k).map(c => c.id) : []));
    T.irPara(b ? b.de : m ? m.de : T.agRef.current); destacar();
  };
  const alternar = () => (velRef.current ? T.parar() : T.tocar(1));
  const alternarIma = () => { avisar(`Ímã ${ima ? "desligado" : "ligado"}.`); setIma(!ima); };
  const desfazer = () => L.pedir("desfazer", {});
  const refazer = () => L.pedir("refazer", {});
  const salvarVersao = async nome => { const r = await L.pedir("versoes", { nome: nome || "" }); if (r) avisar("Versão salva."); };
  const apagar = fechar => sel.size && fazer("apagar", { clipes: [...sel], fechar: !!fechar });
  const duplicar = () => prim && fazer("duplicar", { clipe: prim });
  const dividir = () => {
    const ag = T.agRef.current, c = clipe(prim) || seq.clipes.find(y => y.inicio < ag && ag < y.inicio + y.dur && pronto(y));
    if (!c) return avisar("Ponha a agulha em cima de um clipe para dividir.", "erro");
    return fazer("dividir", { clipe: c.id, quadro: Math.round(ag) });
  };
  const corte = dir => {
    const ag = T.agRef.current, bs = [...new Set(seq.clipes.flatMap(c => [c.inicio, c.inicio + c.dur]))].sort((a, b) => a - b);
    const alvo = dir > 0 ? bs.find(b => b > ag + 0.5) : bs.reverse().find(b => b < ag - 0.5);
    if (alvo != null) { T.parar(); T.irPara(alvo); }
  };
  const apararAgulha = lado => { const c = clipe(prim); if (c) fazer("aparar", { clipe: c.id, lado, quadro: Math.round(T.agRef.current) }); };
  const passoVel = dir => {
    const c = clipe(prim); if (!c) return;
    const i = VELS.indexOf(c.velocidade) < 0 ? VELS.indexOf(1) : VELS.indexOf(c.velocidade), n = Math.max(0, Math.min(VELS.length - 1, i + dir));
    if (n !== i) fazer("editar", { clipe: c.id, velocidade: VELS[n] });
  };
  const regravar = async msg => { avisar(msg + " Regravando só esta parte (acompanhe na Produção)."); aoMudarProducao(); await L.carregar(); };
  const peca = async corpo => {
    try { const r = await linhaApi(id, "peca", corpo); await regravar(r.feito + "."); } catch (er) { avisar(er.message, "erro"); }
  };
  const soVoz = async b => {
    try {
      const r = await reprovarBloco(id, b, "so_voz");
      await regravar(`Voz do bloco ${b} sendo refeita${r.retomou ? "" : " (a produção segue quando você continuar)"}.`);
    } catch (er) { avisar(er.message, "erro"); }
  };
  const gravar = async () => {
    try { await linhaApi(id, "gravar", {}); avisar("Gravando: acompanhe na Produção."); aoMudarProducao(); } catch (er) { avisar(er.message, "erro"); }
  };

  teclaRef.current = ev => {
    const alvo = ev.target;
    // só teclas no editor, ou na página depois de um clique nele (foco na conversa, num link ou num botão de fora: não)
    const noEditor = raizRef.current && raizRef.current.contains(alvo);
    if (!noEditor && !(dentro.current && (alvo === document.body || alvo === document.documentElement))) return;
    if (alvo.closest && alvo.closest("input,textarea,select,[contenteditable='true'],[contenteditable='']")) return;
    if (document.querySelector(".janela-fundo, .menu-pop")) return;
    const k = (ev.key || "").toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey, seta = ev.key === "ArrowLeft" || ev.key === "ArrowRight", dir = ev.key === "ArrowLeft" ? -1 : 1;
    let f = null;
    if (ev.code === "Space") { if (alvo.closest && alvo.closest("button")) return; f = alternar; }
    else if (seta && ev.altKey) f = () => sel.size && fazer("mover", { clipes: [...sel], delta: dir * (ev.shiftKey ? 5 : 1) });
    else if (seta && !ctrl) f = () => { T.parar(); T.irPara(T.agRef.current + dir * (ev.shiftKey ? qps : 1)); };
    else if ((ev.key === "ArrowUp" || ev.key === "ArrowDown") && !ctrl) f = () => corte(ev.key === "ArrowDown" ? 1 : -1);
    else if (ctrl && k === "z") f = ev.shiftKey ? refazer : desfazer;
    else if (ctrl && k === "y") f = refazer;
    else if (ctrl && k === "s") f = () => salvarVersao("");
    else if (ctrl && k === "a") f = () => selecionar(new Set(seq.clipes.filter(pronto).map(c => c.id)), null);
    else if (ctrl && ["=", "+", "-"].includes(ev.key)) f = () => zoomPara(ppqAgora() * (ev.key === "-" ? 1 / 1.5 : 1.5));
    else if (ctrl && k === "d") f = duplicar;
    else if (ctrl || ev.altKey) return;
    else if (ev.key === "Delete" || ev.key === "Backspace") f = () => apagar(ev.shiftKey);
    else if (ev.shiftKey && k === "z") f = caber;
    else if (k === "j" || k === "k" || k === "l") f = () => {
      if (k === "k") return T.parar();
      const s = k === "l" ? 1 : -1, v = velRef.current;
      T.tocar(Math.sign(v) === s ? Math.max(-4, Math.min(4, v * 2)) : s);
    };
    else if (k === "c") f = dividir;
    else if (k === "v" || k === "b") f = () => setFerr(k === "v" ? "sel" : "lamina");
    else if (k === "s") f = alternarIma;
    else if (k === "q" || k === "w") f = () => apararAgulha(k === "q" ? "esq" : "dir");
    else if (ev.key === "[" || ev.key === "]") f = () => passoVel(ev.key === "]" ? 1 : -1);
    else if (ev.key === "?") f = () => setJanela({ tipo: "atalhos" });
    if (!f) return;
    ev.preventDefault();
    f();
  };

  acoes.current = {
    agRef: T.agRef, ima, op: fazer, irPara: T.irPara, prever, selecionar, escolherPeca, destacar, avisar, gestoRef,
    abrirMenuClipe: (x, y, cid) => setMenu({ tipo: "clipe", x, y, cid }),
    zoomPor: (f, x) => zoomPara(ppqAgora() * f, x),
    mudarAlt: d => setAlt(a => Math.max(ALT_MIN, Math.min(ALT_MAX, a + d))),
    rolou: () => { if (!velRef.current) T.rolMao.current = Date.now(); }
  };

  const ag = T.agulha, cv = noPrograma(seq, ag, "video");
  const cena = cv ? [cv.origem && cv.origem.cena != null ? `Cena ${cv.origem.cena + 1}` : "", cv.nome].filter(Boolean).join(" · ") : "";
  const legenda = leg ? ((e.legenda || []).find(b => b.de <= ag && ag < b.ate) || {}).texto || "" : "";
  const x = {
    id, e, seq, qps, total, ed, sel, prim, mot, bloco, agulha: ag, agRef: T.agRef, tocando: T.vel !== 0, op: fazer, pedir: L.pedir, avisar,
    irPara: T.irPara, regravar, peca, soVoz, salvarVersao, leg, setLeg, seg, setSeg, setAba, abrir: setJanela, alternar,
    videoRef: T.videoRef, audioRef: T.audioRef, quadroRef, semImagem: T.semImagem, destaque, cena, legenda
  };
  const arrastarDiv = ev => {
    const el = ev.currentTarget, y0 = ev.clientY, a0 = alto;
    let ultimo = a0;
    el.setPointerCapture(ev.pointerId);
    const mv = m => { ultimo = Math.max(200, Math.min(window.innerHeight - 260, a0 + m.clientY - y0)); setAlto(ultimo); };
    const up = () => { el.removeEventListener("pointermove", mv); guardarAlto(id, ultimo); };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up, { once: true });
  };
  const teclaDiv = ev => {
    if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
    ev.preventDefault();
    const n = Math.max(200, Math.min(window.innerHeight - 260, alto + (ev.key === "ArrowDown" ? 20 : -20)));
    setAlto(n); guardarAlto(id, n);
  };
  const fechar = () => setJanela(null);

  return (
    <div className="lt-tela" ref={raizRef}>
      <Ferramentas id={id} e={e} ed={ed} salvo={L.salvo} aoDesfazer={desfazer} aoRefazer={refazer} aoSalvarVersao={() => salvarVersao("")} aoGravar={gravar} />
      <Propostas x={x} />
      <section className="editor-topo" style={{ height: alto }} aria-label="Prévia e propriedades">
        <Previa x={x} />
        <div className="lado"><Lado aba={aba} setAba={setAba} x={x} /></div>
      </section>
      <div className="lt-div" role="separator" aria-orientation="horizontal" aria-label="Mudar o tamanho da prévia (setas para cima e para baixo)"
        tabIndex={0} title="Arraste para mudar o tamanho" onPointerDown={arrastarDiv} onKeyDown={teclaDiv} />
      <section className="cartao linha-tempo" aria-label="Linha do tempo">
        <LtCab x={x} ferr={ferr} setFerr={setFerr} ima={ima} alternarIma={alternarIma} ppq={ppq} ppqMin={ppqMin} zoomPara={zoomPara} caber={caber}
          irAgulha={irAgulha} novaTrilha={() => setJanela({ tipo: "trilha" })} atalhos={() => setJanela({ tipo: "atalhos" })}
          onda={L.onda} ondaIndo={L.ondaIndo} pedirOnda={L.pedirOnda} />
        <div className="lt-corpo">
          <Nomes e={e} alt={alt} leg={leg} ed={ed} renomeando={renomeando} setRenomeando={setRenomeando} menuAberto={menu && menu.tipo === "trilha" ? menu.t : null}
            aoTrilha={(t, a) => fazer("trilha", { acao: a, trilha: t })} aoRenomear={(t, nome) => fazer("trilha", { acao: "renomear", trilha: t, nome })}
            aoMenu={(t, el) => { const r = el.getBoundingClientRect(); setMenu(m => (m && m.t === t.id ? null : { tipo: "trilha", t: t.id, x: r.right + 8, y: r.top, dono: el })); }} />
          <Pistas id={id} e={e} ppq={ppq} alt={alt} leg={leg} sel={sel} ferr={ferr} mot={mot} bloco={bloco} onda={L.onda}
            roloRef={roloRef} agEl={T.agEl} retRef={retRef} rotRef={rotRef} acoes={acoes} />
        </div>
        <div className="lt-pe">
          {LEGENDA.map(([c, n]) => <span key={n}><i className={"lt-lg " + c} />{n}</span>)}
          <span className="dica-regua">Clique na régua para mover a agulha · arraste a agulha amarela, ← → de quadro em quadro · o ímã gruda na agulha, nas bordas e nos marcadores</span>
        </div>
      </section>
      <div className="lt-ret" ref={retRef} hidden />
      <div className="lt-rot" ref={rotRef} hidden aria-hidden="true" />
      {menu && menu.tipo === "trilha" && (
        <MenuTrilha e={e} tid={menu.t} x={menu.x} y={menu.y} dono={menu.dono} aoFechar={() => setMenu(null)} fazer={fazer} setRenomeando={setRenomeando} />
      )}
      {menu && menu.tipo === "clipe" && (
        <MenuClipe e={e} c={clipe(menu.cid)} agulha={T.agRef.current} ed={ed} x={menu.x} y={menu.y} aoFechar={() => setMenu(null)}
          dividir={dividir} duplicar={duplicar} apagar={apagar} refazerBloco={b => setJanela({ tipo: "bloco", b })} trocarMidia={() => setAba("acervo")} />
      )}
      <AnimatePresence>
        {janela && janela.tipo === "quadros" && <JanelaQuadros key="q" id={id} aoFechar={fechar} />}
        {janela && janela.tipo === "previa" && <JanelaPrevia key="p" id={id} quadro={janela.quadro} qps={qps} aoFechar={fechar} />}
        {janela && janela.tipo === "atalhos" && <JanelaAtalhos key="a" aoFechar={fechar} />}
        {janela && janela.tipo === "trilha" && <JanelaNovaTrilha key="t" fazer={fazer} aoFechar={fechar} />}
        {janela && janela.tipo === "bloco" && <JanelaRefazerBloco key="b" id={id} b={janela.b} avisar={avisar} aoFeito={aoMudarProducao} aoFechar={fechar} />}
      </AnimatePresence>
    </div>
  );
}

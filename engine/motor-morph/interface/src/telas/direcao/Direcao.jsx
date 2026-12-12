// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { TriangleAlert as AlertTriangle, ArrowLeft, ChevronDown, Clock, Copy, Film, History, Play, RefreshCw, Ruler } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { useProjeto, U } from "../../projeto.js";
import { api } from "../../api.js";
import { hrefDe } from "../../rota.js";
import { etapaOk, fmt, minutos } from "../projeto/comum.js";
import { bloqueadoDe, lerStoryboard, mesclarCenas } from "./dados.js";
import Cenas from "./Cenas.jsx";
import Cena from "./Cena.jsx";
import Lado from "./Lado.jsx";
import { JanelaEstimar, JanelaHistorico, JanelaPrevia } from "./Janelas.jsx";
import "../../estilo/direcao.css";

function MenuMais({ id, cs }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (ref.current && !ref.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => { if (ev.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  const copiar = async () => {
    const t = cs.filter(x => x.prompt_ia).map(x => `Cena ${x.n + 1}: ${x.prompt_ia}`).join("\n\n");
    setAberto(false);
    if (!t) { avisar("Nenhuma cena tem prompt de imagem ainda.", "erro"); return; }
    try { await navigator.clipboard.writeText(t); avisar("Prompts de imagem copiados."); }
    catch (e) { avisar("Não deu para copiar: " + (e.message || e), "erro"); }
  };
  return (
    <div className="menu-mais" ref={ref}>
      <button type="button" className="bt bt-fantasma" aria-expanded={aberto} aria-haspopup="true" onClick={() => setAberto(!aberto)}>
        Mais<ChevronDown className="ico ico-p" />
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div className="menu-mais-lista" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: reduzir ? 0 : 0.16 }}>
            <button type="button" onClick={copiar}><Copy className="ico ico-p" />Copiar prompts para o Flow</button>
            <a href={hrefDe("/p/" + U(id) + "/linha")}><Film className="ico ico-p" />Abrir a linha do tempo</a>
            <a href={hrefDe("/p/" + U(id) + "/producao")}><Play className="ico ico-p" />Criar vídeo completo (na Produção)</a>
            <button type="button" disabled aria-disabled="true"><Ruler className="ico ico-p" />Registrar uma medição<span className="selo selo-breve">em breve</span></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Direcao({ params }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const reduzir = useReducedMotionConfig();
  const [sb, setSb] = useState(null);
  const [sbErro, setSbErro] = useState("");
  const [sel, setSel] = useState(null);
  const [aba, setAba] = useState("direcao");
  const [janela, setJanela] = useState("");
  const [prev, setPrev] = useState(null);

  const lerSb = useCallback(async () => {
    try { setSb(await lerStoryboard(id)); setSbErro(""); }
    catch (e) { setSb({ cenas: [] }); setSbErro(e.message || String(e)); }
  }, [id]);
  useEffect(() => { lerSb(); }, [lerSb]);
  const atualizar = useCallback(async () => { await Promise.all([recarregar(), lerSb()]); }, [recarregar, lerSb]);
  const irMotion = useCallback(() => {
    setAba("visual");
    setTimeout(() => { const el = document.getElementById("dv-motion"); if (el) el.scrollIntoView({ block: "center", behavior: reduzir ? "auto" : "smooth" }); }, 60);
  }, [reduzir]);

  const avisar = useAvisar();
  const [preparando, setPreparando] = useState(false);
  const [confirmaPrep, setConfirmaPrep] = useState(false);
  // o mesmo rodar("direcao", já tem cenas?) da tela clássica: uma chamada de IA faz (ou refaz) os planos a partir do roteiro.
  // Preparar de novo apaga as edições do storyboard: pede o segundo toque (a clássica perguntava com a janela do navegador).
  const preparar = async () => {
    const jaTem = (p.cenas || []).length > 0;
    if (jaTem && !confirmaPrep) { setConfirmaPrep(true); return; }
    setConfirmaPrep(false);
    setPreparando(true);
    try { await api("/api/projetos/" + U(id) + "/etapa", { ate: "direcao", refazer: jaTem }); avisar("A Motor MORPH está preparando as cenas a partir do roteiro."); await atualizar(); }
    catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setPreparando(false); }
  };

  if (!p) {
    return erro ? (
      <div className="vazio" role="alert">
        <h3>Não deu para abrir o projeto</h3><p>{erro}</p>
        <button type="button" className="bt" onClick={recarregar}>Tentar de novo</button>
      </div>
    ) : <p className="texto-p" role="status">Carregando o projeto…</p>;
  }

  const cs = mesclarCenas(p, sb);
  const c = cs.find(x => x.n === sel) || cs[0];
  const bloqueado = bloqueadoDe(p);
  const voz = etapaOk(p, "voz");
  const chars = (p.roteiro && p.roteiro.caracteres) || 0;
  const producao = hrefDe("/p/" + U(id) + "/producao");
  const textoPreparar = cs.length ? "Preparar de novo a partir do roteiro" : "Preparar a partir do roteiro";

  return (
    <Projeto p={p} id={id} etapa="producao" recarregar={atualizar}>
      <div className="dv-tela">
        {erro && (
          <div className="proj-aviso erro dv-aviso" role="alert">
            <AlertTriangle className="ico ico-p" /><p>Não deu para atualizar o projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
          </div>
        )}
        <header className="topo-tela dv-topo">
          <div className="dv-topo-titulo">
            <a href={producao} className="bt bt-fantasma bt-pequeno"><ArrowLeft className="ico ico-p" />Voltar à Produção</a>
            <h2 className="titulo-secao dv-titulo">Direção visual</h2>
            <p className="dv-projeto-linha">
              <strong>Longo</strong>
              {chars > 0 && <span>· {fmt(chars)} caracteres · ~{minutos(chars, p)} min, estimativa</span>}
              <span>· {cs.length} cenas</span>
            </p>
          </div>
          <div className="fila dv-topo-acoes">
            {voz && !bloqueado ? (
              <button type="button" className="bt" disabled={preparando} onClick={preparar} data-fn="pr_storyboard_preparar"
                title="Usa IA: uma chamada refaz os planos de todas as cenas a partir do roteiro aprovado">
                <RefreshCw className="ico ico-p" />{preparando ? "Mandando preparar…" : confirmaPrep ? "Sim, preparar de novo" : textoPreparar}
              </button>
            ) : (
              <button type="button" className="bt" disabled aria-disabled="true" data-fn="pr_storyboard_preparar"
                title={voz ? "A produção está rodando" : "Disponível após a narração"}>
                <RefreshCw className="ico ico-p" />{textoPreparar}
              </button>
            )}
            <button type="button" className="bt bt-fantasma" onClick={() => setJanela("estimar")}><Clock className="ico ico-p" />Estimar créditos e tokens</button>
            <button type="button" className="bt bt-fantasma" onClick={() => setJanela("historico")} data-fn="pr_storyboard_historico">
              <History className="ico ico-p" />Histórico de decisões
            </button>
            <MenuMais id={id} cs={cs} />
          </div>
        </header>
        <p className="texto-p dv-ponte" role={confirmaPrep ? "alert" : undefined}>{confirmaPrep
          ? <>Preparar de novo refaz o plano inteiro e substitui as edições do storyboard. Toque em “Sim, preparar de novo” para continuar, ou <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setConfirmaPrep(false)}>desistir</button>.</>
          : "Preparar o storyboard é uma chamada de IA. Preparar de novo refaz o plano inteiro e substitui as edições feitas aqui."}</p>

        {sbErro && cs.length > 0 && (
          <div className="proj-aviso dv-aviso" role="alert">
            <AlertTriangle className="ico ico-p" /><p>Não deu para ler o estado das cenas: {sbErro}</p>
            <button type="button" className="bt bt-pequeno" onClick={lerSb}>Tentar de novo</button>
          </div>
        )}

        <div className={"dv-grade" + (c ? "" : " dv-sem-cenas")}>
          {c ? (
            <>
              <Cenas id={id} p={p} cs={cs} c={c} aoEscolher={setSel} bloqueado={bloqueado} aoMudou={atualizar} />
              <Cena key={`${c.n}:${c.ini}:${c.fim}:${(c.fala || "").length}`} id={id} p={p} c={c} cs={cs} bloqueado={bloqueado}
                aoMudou={atualizar} aoIr={setSel} aoAba={setAba} aoMotion={irMotion} aoPrevia={() => setJanela("previa")} />
            </>
          ) : (
            <section className="vazio dv-vazio">
              <div className="vazio-ico"><Film className="ico" /></div>
              <h3>Ainda não há cenas</h3>
              <p>{voz ? "Prepare o storyboard a partir do roteiro, na Produção: as cenas seguem os tempos reais da narração."
                : "Gere a narração (etapa Voz) antes: o storyboard segue os tempos reais da fala."}</p>
              {voz ? <a className="bt" href={producao}>Ir para a Produção</a> : <a className="bt" href={hrefDe("/p/" + U(id) + "/voz")}>Ir para a Voz</a>}
              <p className="texto-p">Enquanto isso, ajuste guias, estilo, personagens e avatar ao lado: tudo vale no próximo storyboard.</p>
            </section>
          )}
          <Lado id={id} p={p} sb={sb} cs={cs} c={c} aba={aba} aoAba={setAba} bloqueado={bloqueado} aoMudou={atualizar} prev={prev} aoPrev={setPrev} />
        </div>
      </div>

      <AnimatePresence>
        {janela === "historico" && <JanelaHistorico key="historico" id={id} aoFechar={() => setJanela("")} />}
        {janela === "estimar" && <JanelaEstimar key="estimar" id={id} p={p} cs={cs} prev={prev} aoPrev={setPrev} aoFechar={() => setJanela("")} />}
        {janela === "previa" && <JanelaPrevia key="previa" id={id} cs={cs} aoFechar={() => setJanela("")} />}
      </AnimatePresence>
    </Projeto>
  );
}

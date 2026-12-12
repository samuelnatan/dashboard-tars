// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, ChevronRight, Clock, Crop, Film, Map as IcoMapa, Mic, MonitorPlay, Play, RefreshCw, Scissors, Search, Sparkles, Upload } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { etapaOk } from "../projeto/comum.js";
import { trocarCena, virarMotion } from "./dados.js";
import Criterios from "./Criterios.jsx";
import ModoBusca from "./ModoBusca.jsx";
import Renderizar from "./Renderizar.jsx";

function EmBreve({ ico: Ico, titulo, meta }) {
  return (
    <button type="button" className="cn-opcao em-breve" disabled aria-disabled="true">
      <span className="cn-opcao-ico"><Ico className="ico ico-p" /></span>
      <span className="cn-opcao-texto"><span className="cn-opcao-titulo">{titulo}</span><span className="cn-opcao-meta">{meta}</span></span>
      <span className="selo selo-breve">em breve</span>
    </button>
  );
}

// trocar a mídia da cena (buscar, arquivo seu, virar motion) e refazer a cena
export default function TrocarMidia({ id, p, c, aoBuscar, aoTrocado, bloqueado }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const campo = useId();
  const [q, setQ] = useState((c.busca || [])[0] || "");
  const [crit, setCrit] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [virando, setVirando] = useState(false);
  const arq = useRef(null);
  const prod = hrefDe("/p/" + U(id) + "/producao");
  const mapa = "/web/mapa.html?p=" + U(id);

  const enviar = async f => {
    if (arq.current) arq.current.value = "";
    if (!f) return;
    setEnviando(true);
    try { await trocarCena(id, c.n, f); avisar(`Cena ${c.n + 1} trocada. Na Produção, Retomar refaz só as cenas trocadas.`); await aoTrocado(); }
    catch (e) { avisar(`Cena ${c.n + 1}: ${e.message}`, "erro"); }
    setEnviando(false);
  };
  const virar = async () => {
    setVirando(true);
    try { await virarMotion(id, c.n); avisar("Esta cena vira motion na próxima busca de materiais."); await aoTrocado(); }
    catch (e) { avisar(e.message, "erro"); }
    setVirando(false);
  };

  return (
    <>
      <div className="cn-bloco" data-fn="pr_trocar_cena">
        <h4 className="cn-bloco-titulo">Trocar a mídia desta cena</h4>
        <div className="cn-opcoes">
          <button type="button" className="cn-opcao" onClick={() => aoBuscar(q)} data-fn="pr_buscar_materiais">
            <span className="cn-opcao-ico"><Search className="ico ico-p" /></span>
            <span className="cn-opcao-texto"><span className="cn-opcao-titulo">Buscar outro material</span><span className="cn-opcao-meta">Pexels, Pixabay, acervos livres e YouTube</span></span>
            <ChevronRight className="ico ico-p" />
          </button>
          <button type="button" className="cn-opcao" disabled={enviando} onClick={() => arq.current && arq.current.click()} data-fn="pr_trocar_cena">
            <span className="cn-opcao-ico"><Upload className="ico ico-p" /></span>
            <span className="cn-opcao-texto"><span className="cn-opcao-titulo">{enviando ? "Enviando…" : "Usar um arquivo meu"}</span><span className="cn-opcao-meta">Vídeo ou imagem do computador</span></span>
            <ChevronRight className="ico ico-p" />
          </button>
          {c.meio !== "motion" && (
            <button type="button" className="cn-opcao" disabled={virando || bloqueado} onClick={virar} title="Esta cena vira motion na próxima busca de materiais">
              <span className="cn-opcao-ico"><Film className="ico ico-p" /></span>
              <span className="cn-opcao-texto"><span className="cn-opcao-titulo">{virando ? "Mudando…" : "Virar motion"}</span><span className="cn-opcao-meta">Vale na próxima busca de materiais</span></span>
              <ChevronRight className="ico ico-p" />
            </button>
          )}
          <EmBreve ico={MonitorPlay} titulo="Print do YouTube" meta="Cole o link e o momento" />
          <EmBreve ico={Sparkles} titulo="Gerar no Flow" meta="Imagens por prompt no Flow" />
        </div>
        <input ref={arq} type="file" accept="image/*,video/*" hidden aria-label={`Arquivo para a cena ${c.n + 1}`} onChange={e => enviar(e.target.files[0])} />

        <div className="cn-busca-ajustes">
          <label className="texto-p" htmlFor={campo}>O que procurar (em inglês acha mais)</label>
          <div className="cn-q-linha">
            <input id={campo} className="campo" type="text" value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") aoBuscar(q); }} />
            <button type="button" className="bt bt-pequeno" onClick={() => aoBuscar(q)}><Search className="ico ico-p" />Buscar</button>
          </div>
          <button type="button" className="bt bt-fantasma bt-pequeno cn-criterios-bt" aria-expanded={crit} aria-controls={"cn-crit-" + c.n}
            onClick={() => setCrit(!crit)} data-fn="pr_criterios_cena">
            <Clock className="ico ico-p" />Critérios de busca<ChevronDown className="ico ico-p" />
          </button>
          <AnimatePresence initial={false}>
            {crit && (
              <motion.div key="crit" id={"cn-crit-" + c.n} className="cn-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
                <Criterios id={id} p={p} recarregar={aoTrocado} />
              </motion.div>
            )}
          </AnimatePresence>
          <ModoBusca id={id} p={p} recarregar={aoTrocado} />
        </div>
        <p className="texto-p">Trocar uma cena: na <a href={prod}>Produção</a>, Retomar refaz só as cenas trocadas.</p>
      </div>

      <div className="cn-bloco">
        <h4 className="cn-bloco-titulo">Refazer esta cena</h4>
        <div className="cn-acoes">
          <Renderizar id={id} className="bt bt-pequeno cn-largo" desligado={bloqueado || c.meio !== "motion" || !etapaOk(p, "midia")} aoFeito={aoTrocado} pergunta="Renderizar na placa de vídeo as cenas que mudaram (inclui esta)?"
            data-fn="pr_previa_cena" title="Renderiza na placa de vídeo as cenas que mudaram (inclui esta)">
            <Play className="ico ico-p" /><span>Gerar prévia desta cena</span>
          </Renderizar>
          <button type="button" className="bt bt-pequeno cn-largo em-breve" disabled aria-disabled="true">
            <RefreshCw className="ico ico-p" /><span>Regerar a cena</span><span className="selo selo-breve">em breve</span></button>
          <button type="button" className="bt bt-pequeno cn-largo em-breve" disabled aria-disabled="true">
            <Mic className="ico ico-p" /><span>Regerar só a voz</span><span className="selo selo-breve">em breve</span></button>
          <button type="button" className="bt bt-pequeno cn-largo em-breve" disabled aria-disabled="true">
            <Scissors className="ico ico-p" /><span>Refazer um trecho</span><span className="selo selo-breve">em breve</span></button>
          <a className="bt bt-pequeno cn-largo" href={mapa} target="_blank" rel="noopener noreferrer" data-fn="pr_mapa">
            <IcoMapa className="ico ico-p" /><span>Conferir mapa</span><span className="selo selo-breve">opcional</span></a>
          <a className="bt bt-pequeno cn-largo" href={mapa} target="_blank" rel="noopener noreferrer" data-fn="pr_mapa_regiao">
            <Crop className="ico ico-p" /><span>Desenhar uma caixa e recortar na placa</span></a>
        </div>
        <p className="texto-p">
          {c.meio !== "motion" ? "A prévia desta cena sai quando a Produção renderiza as cenas trocadas."
            : etapaOk(p, "midia") ? "A prévia renderiza na placa de vídeo as cenas que mudaram (inclui esta)."
              : "A prévia desta cena precisa da mídia pronta: termine a busca de materiais na Produção."}
        </p>
        <p className="texto-p">O mapa é opcional: o automático já serve. Abre numa aba nova; recortar uma caixa usa a placa de vídeo (cerca de 1 minuto).</p>
      </div>
    </>
  );
}

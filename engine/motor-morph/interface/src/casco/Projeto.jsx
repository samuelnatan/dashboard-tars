// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, BookOpen, Check, Film, CircleHelp as HelpCircle, Info, MessageCircle, Pencil, TriangleAlert as AlertTriangle, X } from "lucide-react";
import { hrefDe } from "../rota.js";
import { U } from "../projeto.js";
import { CAP_DA_ETAPA, ETAPAS, ETAPA_NOME, FAIXA, ROTULO_ETAPA, SEM_IA, TRILHA_DE, feitoDe, frase, loginDoErro, resumoFeito, subDe, useNomesEstilo } from "../telas/projeto/comum.js";
import { retomar } from "../telas/projeto/dadosProducao.js";
import { useAvisar } from "./avisos.jsx";
import ProjetoMenu, { JanelaPasta, JanelaRenomear } from "./ProjetoMenu.jsx";
import JanelaIaParou from "./JanelaIaParou.jsx";
import "../estilo/projeto.css";

const lerFaixa = etapa => { try { return localStorage.getItem("motor_morph.faixa." + etapa) !== "fechada"; } catch (e) { return true; } };
const lerParadaIA = nome => { try { return localStorage.getItem("motor_morph.ia_parou." + nome) || ""; } catch (e) { return ""; } };
const gravarParadaIA = (nome, v) => { try { localStorage.setItem("motor_morph.ia_parou." + nome, v); } catch (e) { /* sem armazenamento: só volta a abrir */ } };
const PONTO = { rodando: "ponto", falhou: "ponto atraso" };

// trilha das etapas; sem projeto (antes de criar) vira só texto, com a Ideia marcada
// vídeo 100% animado: o motor desenha tudo, então Motion e Material não existem na trilha
const SO_COM_MIDIA = ["motion", "material"];
export function Trilha({ p, id, etapa, animado }) {
  const semMidia = animado || !!(p && p.entrada && p.entrada.animado);
  const nomes = useNomesEstilo(!!p);
  const reduzir = useReducedMotionConfig();
  const lista = useRef(null);
  const atual = TRILHA_DE[etapa] || etapa;
  const feito = p ? feitoDe(p) : {}, sub = p ? subDe(p, nomes) : {};
  useEffect(() => {
    const a = lista.current && lista.current.querySelector('[aria-current="step"]');
    if (a && a.scrollIntoView) a.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [atual]);
  return (
    <LayoutGroup id="trilha-etapas">
      <ol className="etapas" aria-label="Etapas do vídeo" ref={lista} data-fn="etapas_longo">
        {ETAPAS.filter(([k]) => !(semMidia && SO_COM_MIDIA.includes(k))).map(([k, n], i) => {
          const ativo = k === atual, ok = !!feito[k];
          const cls = "etapa" + (ativo ? " ativo" : "") + (ok ? " feito" : "");
          const dica = [n, sub[k], ativo ? "você está aqui" : ok ? "feito" : ""].filter(Boolean).join(" · ");
          const miolo = (
            <>
              {ativo && <motion.span layoutId="etapa-pilula" className="etapa-pilula" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
              <b>{ok && !ativo ? <Check className="ico" aria-hidden="true" /> : i + 1}</b>{n}
              <span className="proj-oculto">{ok && !ativo ? " (feito)" : ""}{sub[k] ? `: ${sub[k]}` : ""}</span>
            </>
          );
          return (
            <li key={k}>
              {p ? <a className={cls} href={hrefDe("/p/" + U(id) + "/" + k)} aria-current={ativo ? "step" : undefined} title={dica}>{miolo}</a>
                : <span className={cls} aria-current={ativo ? "step" : undefined} title={dica}>{miolo}</span>}
            </li>
          );
        })}
      </ol>
    </LayoutGroup>
  );
}

function AvisosProjeto({ p }) {
  const avisar = useAvisar();
  const [retomando, setRetomando] = useState(false);
  const continuar = async () => {
    setRetomando(true);
    try { await retomar(p.nome); avisar("Produção retomada de onde parou."); } catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setRetomando(false); }
  };
  const extra = (p.avisos || []).map(a => (typeof a === "string" ? a : (a && (a.texto || a.mensagem)) || "")).filter(Boolean);
  const antes = p.antes_de_produzir || [];
  const falhou = p.estado === "falhou", login = falhou && loginDoErro(p.erro);
  // parou por causa da IA: a janela abre sozinha uma vez por parada (fechada, volta pelo botão "Usar outra IA")
  // a parada é a etapa, a hora em que ela começou e o erro; a hora do arquivo mudava a cada gravação e reabria a janela
  const paradaIA = falhou && p.erro_ia ? `${p.falhou_em}|${p.erro_inicio || ""}|${(p.erro || "").slice(0, 120)}` : "";
  const [janelaIA, setJanelaIA] = useState(false);
  useEffect(() => { if (paradaIA && lerParadaIA(p.nome) !== paradaIA) setJanelaIA(true); }, [paradaIA, p.nome]);
  const fecharIA = () => { gravarParadaIA(p.nome, paradaIA); setJanelaIA(false); };
  if (!falhou && !antes.length && !extra.length && !p.usa_navegador) return null;
  const n = antes.length + extra.length + (p.usa_navegador ? 1 : 0);
  return (
    <div className="proj-avisos">
      {falhou && (
        <div className="proj-aviso erro" role="alert">
          <AlertTriangle className="ico ico-p" />
          <div>
            {login ? <p>O login do {login} venceu, por isso a produção parou. Entre de novo e depois continue (ou troque a IA de texto).</p>
              : <p>Parou em {ETAPA_NOME[p.falhou_em] || "uma etapa"}: {p.erro || "erro sem detalhe"}</p>}
            <div className="fila">
              <button type="button" className="bt bt-pequeno bt-principal" disabled={retomando} onClick={continuar} data-fn="erro_botao_continuar"
                title="Retoma a produção da etapa que parou, sem refazer o que já ficou pronto. Usa a placa de vídeo e a IA.">{retomando ? "Retomando…" : "Continuar de onde parou"}</button>
              {p.erro_ia && <button type="button" className="bt bt-pequeno" onClick={() => setJanelaIA(true)}>Usar outra IA</button>}
            </div>
            {login && (
              <div className="fila">
                <a className="bt bt-pequeno" href={hrefDe("/conexoes/cerebros")}>Entrar de novo no {login}</a>
                <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/inteligencia")}>Trocar a IA de texto</a>
              </div>
            )}
          </div>
        </div>
      )}
      {falhou && janelaIA && (
        <JanelaIaParou p={p} aoFechar={fecharIA} />
      )}
      {n > 0 && (
        // dobrados: muitos avisos empurravam a etapa (e a linha do tempo) para fora da tela; com 1 ou 2 ficam abertos
        <details className="proj-avisos-dobra" data-fn="pr_avisos_dobrados" open={n <= 2}>
          <summary><Info className="ico ico-p" />{n === 1 ? "1 aviso deste vídeo" : `${n} avisos deste vídeo`}<span className="proj-avisos-ver">ver</span></summary>
          <div className="proj-avisos">
            {antes.length > 0 && (
              // os avisos "sem música" e "sem login das imagens" são linhas desta lista, escritas pelo servidor
              <div className="proj-aviso" data-fn="aviso_sem_musica">
                <Info className="ico ico-p" />
                <div><p><strong>Antes de produzir, confira:</strong></p><ul data-fn="aviso_sem_login_imagens">{antes.map((x, i) => <li key={i}>{x}{x.startsWith(SEM_IA) && <> <a className="bt bt-pequeno" href={hrefDe("/")} data-fn="aviso_antes_de_produzir_sem_ia">Conectar uma IA de texto</a></>}</li>)}</ul></div>
              </div>
            )}
            {extra.map((x, i) => <div key={i} className="proj-aviso"><Info className="ico ico-p" /><p>{x}</p></div>)}
            {p.usa_navegador && (
              <div className="proj-aviso"><Info className="ico ico-p" />
                {(p.entrada || {}).animado
                  ? <p>O vídeo animado é desenhado e gravado pelo navegador, na placa de vídeo. Só a lógica das cenas usa um pouco do processador.</p>
                  : <p>O estilo de motion usa o navegador: a captura dos quadros usa um pouco do processador (a codificação segue na placa). A Motor MORPH avisa antes de produzir.</p>}
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

// moldura comum das telas de um vídeo longo: trilha, título, estado, avisos e o miolo da etapa
export default function Projeto({ p, id, etapa, children, recarregar }) {
  const nomes = useNomesEstilo(true);
  const reduzir = useReducedMotionConfig();
  const [faixa, setFaixa] = useState(() => lerFaixa(etapa));
  const [janela, setJanela] = useState("");
  const e = p.entrada || {};
  const feitos = resumoFeito(p, etapa, nomes);
  const mudarFaixa = sim => {
    setFaixa(sim);
    try { localStorage.setItem("motor_morph.faixa." + etapa, sim ? "aberta" : "fechada"); } catch (er) { /* sem armazenamento: vale só nesta visita */ }
  };
  const depoisDeSalvar = () => { if (recarregar) recarregar(); };

  return (
    <div className="novo-col proj-col">
      <header className="topo-plano">
        <div className="barra-etapas">
          <a href={hrefDe("/")} className="bt bt-fantasma bt-pequeno voltar"><ArrowLeft className="ico ico-p" />Início</a>
          <Trilha p={p} id={id} etapa={etapa} />
          <div className="topo-acoes">
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="O que esta tela faz" title="O que esta tela faz"
              aria-expanded={faixa} aria-controls="proj-faixa" onClick={() => mudarFaixa(!faixa)}><HelpCircle className="ico ico-p" /></button>
            <ProjetoMenu id={id} aoRenomear={() => setJanela("renomear")} aoPasta={() => setJanela("pasta")} />
          </div>
        </div>
        <nav className="proj-abas" aria-label="Deste vídeo" data-fn="pr_abas_projeto">
          <span className="rotulo">Deste vídeo</span>
          {!e.animado && <a className="chip" href={hrefDe("/p/" + U(id) + "/linha")} aria-current={etapa === "linha" ? "page" : undefined}>
            <Film className="ico ico-p" />Linha do tempo</a>}
          <a className="chip" href={hrefDe("/p/" + U(id) + "/conversa")} aria-current={etapa === "conversa" ? "page" : undefined} data-fn="pr_aba_conversa">
            <MessageCircle className="ico ico-p" />Conversa sobre este vídeo</a>
        </nav>

        <AnimatePresence initial={false}>
          {faixa && (
            <motion.div key="faixa" id="proj-faixa" className="proj-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
              <div className="faixa-tela">
                <Info className="ico" />
                <p><strong>O que esta tela faz:</strong> {FAIXA[etapa] || FAIXA.ideia}</p>
                <div className="fila">
                  <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=" + (CAP_DA_ETAPA[etapa] || "cap-producao"))}>
                    <BookOpen className="ico ico-p" />Ver no guia
                  </a>
                  <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Fechar esta explicação" title="Fechar esta explicação"
                    onClick={() => mudarFaixa(false)}><X className="ico ico-p" /></button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div>
          <span className="rotulo">{e.animado ? "Vídeo 100% animado" : "Vídeo longo"} · {ROTULO_ETAPA[etapa] || "Projeto"}</span>
          <div className="titulo-linha">
            <h1 className="titulo-cursivo">{p.titulo || e.titulo || "Novo vídeo"}</h1>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Renomear o projeto" title="Renomear o projeto"
              onClick={() => setJanela("renomear")}><Pencil className="ico ico-p" /></button>
          </div>
          <p className="subtitulo proj-estado" role="status" aria-live="polite">
            <span className={PONTO[p.estado] || "ponto lilas"} />
            {frase(p)}{p.estado === "rodando" ? " · esta tela atualiza sozinha" : ""}
          </p>
        </div>

        {feitos.length > 0 && (
          <ul className="proj-feito" aria-label="O que já foi feito">
            {feitos.map(([r, t]) => <li key={r}><b>{r} <Check className="ico" aria-hidden="true" /></b>{t}</li>)}
          </ul>
        )}
        <AvisosProjeto p={p} />
      </header>

      {children}

      <AnimatePresence>
        {janela === "renomear" && <JanelaRenomear key="renomear" id={id} titulo={p.roteiro ? p.titulo || e.titulo : e.titulo} soNome={!!p.roteiro} aoFechar={() => setJanela("")} aoSalvo={depoisDeSalvar} />}
        {janela === "pasta" && <JanelaPasta key="pasta" id={id} pastaAtual={p.pasta || ""} aoFechar={() => setJanela("")} aoSalvo={depoisDeSalvar} />}
      </AnimatePresence>
    </div>
  );
}

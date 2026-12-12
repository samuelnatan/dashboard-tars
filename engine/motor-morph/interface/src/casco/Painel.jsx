// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { Castle, Copy, Eye, House, Layers, LifeBuoy, ListTodo, Mic, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Sparkles,SlidersHorizontal, Video, Wrench, Zap } from "lucide-react";
import { api } from "../api.js";
import { estaFora, foraRespondeu, useFora } from "../dados.js";
import PainelListas from "./PainelListas.jsx";
import { abrirNovidades } from "./Novidades.jsx";
import { abrirConserte } from "./Conserte.jsx";
import { hrefDe } from "../rota.js";
import { lerNavegador } from "../telas/fila/dados.js";

const CHAVE = "motor_morph.painel";
const CURVA = [0.2, 0.7, 0.2, 1];
const MOV = { foco: { x: 3 } };
const HOVER = { whileHover: "foco", whileFocus: "foco" };
const Mov = ({ children }) => <motion.span className="ico-mov" variants={MOV} transition={{ duration: 0.18 }}>{children}</motion.span>;

// o que roda na placa, em português (o nome do script interno nunca vai para a tela)
const TAREFA_PLACA = { render: "montando as cenas", cabecas: "achando as pessoas no vídeo", whisper: "ouvindo a fala (transcrição)", imagem: "criando imagens",
  audio: "mixando o áudio", estilos: "comparando estilos", qc: "conferindo as imagens", revisor: "revisando as cenas", sons: "criando efeitos sonoros",
  miniatura: "criando a miniatura", mimico: "estudando o estilo (Mímico)", personagem: "desenhando a personagem", recorte: "recortando a pessoa", pandorinha: "desenhando a personagem" };
const tarefaPlaca = g => { const m = String(g.tarefa || "").match(/^(\w+?)(_gpu)?\.py/i); return (m && TAREFA_PLACA[m[1].toLowerCase()]) || "tarefa pesada"; };
const seg = s => { s = Math.max(0, Math.round(+s || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const lerJeito = () => { try { return localStorage.getItem(CHAVE) === "inteiro" ? "inteiro" : "compacto"; } catch { return "compacto"; } };

// a conferência da versão (rotas_atualizacao.conferir_versao): sem resposta é "não conferiu", nunca "atualizado"
const VERSAO_CURTA = { atualizado: "✓ Atualizado", nova: "Versão nova disponível", sem_conferir: "Não consegui conferir a versão" };
const SEM_CONFERIR = { estado: "sem_conferir", msg: "Não consegui conferir se há versão nova (o MOTOR MORPH não respondeu)." };

const MOVIMENTO = { sistema:["seguindo o Windows", "sempre"], sempre: ["ligadas", "nunca"], nunca: ["paradas", "sistema"] };

function Rodape({ fila, config, nFila, movimento }) {
  const [extra, setExtra] = useState({});
  const [msg, setMsg] = useState("");
  const [verBuild, setVerBuild] = useState(false);
  const ler = async () => {
    const [lg, vz, bd] = await Promise.allSettled([api("/api/login-ia"), api("/api/vozlab/omnivoice/status"), api("/api/beta/build")]);
    const v = vz.status === "fulfilled" ? vz.value : null;
    setExtra({
      vencidos: lg.status === "fulfilled" ? lg.value.vencidos || [] : [],
      voz: !v ? "desligado" : v.model_loaded || v.loaded || v.status === "ready" ? "carregado na placa" : "fora da placa",
      build: bd.status === "fulfilled" ? bd.value : null,
    });
  };
  useEffect(() => { ler(); }, []);
  // extensão "conectada" = vista nos últimos 60 s (a mesma regra da tela Conexões); confere a cada 30 s
  const [ext, setExt] = useState(null);
  useEffect(() => {
    let vivo = true;
    const conferir = () => lerNavegador().then(n => { const v = n && n.extensao && n.extensao.vista; if (vivo) setExt(!!v && Date.now() / 1000 - v < 60); }).catch(() => { if (vivo) setExt(false); });
    conferir();
    const t = setInterval(conferir, 30000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const liberar = async () => {
    setMsg("");
    try { await api("/api/vozlab/omnivoice/control", { action: "unload" }); setMsg("Motor de voz fora da placa."); ler(); }
    catch (e) { setMsg(e.message); }
  };
  const f = fila.dados || {}, g = f.gpu || {}, n = f.navegador_esperando || 0, b = extra.build;
  const selo = config.dados && config.dados.inteligencia && config.dados.inteligencia.selo;
  return (
    <ul className="placa-linhas">
      <li>
        <a href={hrefDe("/inteligencia")} data-fn="rodape_cerebro" title={selo ? selo.detalhe || selo.texto || "" : "Inteligência"}>IA de texto: {selo ? selo.curto + (selo.testada === false ? " - não testada" : "") : "ainda não disponível"}</a>
        {extra.vencidos && extra.vencidos.length > 0 && <> · <a href={hrefDe("/conexoes/cerebros")} className="lin-aviso" data-fn="rodape_cerebro" title={extra.vencidos.join(", ")}>login vencido</a></>}
      </li>
      <li>Placa de vídeo: {g.ocupada ? `${tarefaPlaca(g)} · há ${seg(g.desde_s)}` : fila.dados ? "livre" : "ainda não disponível"}</li>
      <li><a href={hrefDe("/fila")} data-fn="rodape_fila" title="Fila e pendências">Fila: {nFila ? `${nFila} rodando` : "vazia"}</a></li>
      <li><button type="button" className="placa-lin-bt" onClick={ler} data-fn="rodape_voz" title="Conferir de novo">Motor de voz: {extra.voz || "conferindo…"}</button></li>
      <li data-fn="rodape_processador">Processador: só organização</li>
      <li>
        {n ? <a href={hrefDe("/navegador")} className="lin-aviso" data-fn="rodape_aceite" title="Geração no navegador">⚠ {n} {n > 1 ? "imagens" : "imagem"} esperando o seu aceite</a>
          : <span data-fn="rodape_aceite">Nenhuma imagem esperando o seu aceite</span>}
      </li>
      {f.navegador_verificacao && <li><a href={hrefDe("/navegador")} className="lin-aviso">⏸ {f.navegador_verificacao}</a></li>}
      <li>
        {b && b.rotulo ? (
          // a gratuita não tem MANIFESTO (conferida null): clicar na versão abre O que mudou
          <button type="button" className="placa-lin-bt" aria-expanded={b.conferida == null ? undefined : verBuild} data-fn="rodape_versao"
            onClick={() => (b.conferida == null ? abrirNovidades() : setVerBuild(!verBuild))} title={b.conferida == null ? "O que mudou nesta versão" : b.versao || ""}>
            {b.rotulo}{b.conferida == null ? "" : b.conferida ? " · ✓ build conferida" : " · ⚠ versões misturadas"}
          </button>
        ) : <span data-fn="rodape_versao">Versão: ainda não disponível</span>}
        {/* a gratuita não tem MANIFESTO: conferida null, não há o que conferir */}
        {verBuild && b && b.conferida != null && (
          <p className="placa-nota">{b.msg} {(b.faltando || []).length} faltando · {(b.alterados || []).length} diferentes do pacote · {(b.sobrando || []).length} de versão antiga</p>
        )}
      </li>
      <li>
        <button type="button" className="placa-lin-bt" onClick={() => movimento.definir(MOVIMENTO[movimento.modo][1])} title="Trocar: seguir o Windows, ligadas ou paradas">
          Animações: {MOVIMENTO[movimento.modo][0]}{movimento.modo === "sistema" && movimento.windowsParado ? " (desligadas nele)" : ""} · trocar
        </button>
      </li>
      <li><a href={hrefDe("/navegador")} data-fn="rodape_extensao" title="Extensão do navegador">Extensão do navegador: {ext === null ? "conferindo…" : ext ? "conectada" : "não conectada"}</a></li>
      <li><button type="button" className="bt bt-pequeno" onClick={liberar} data-fn="painel_placa">Liberar a placa (descarregar a voz)</button></li>
      {msg && <li role="status">{msg}</li>}
    </ul>
  );
}

export default function Painel({ fila, config, rota, movimento }) {
  const [jeito, setJeito] = useState(lerJeito);
  const [placaAberta, setPlacaAberta] = useState(false);
  const ref = useRef(null);
  const primeira = useRef(true);
  const inteiro = jeito === "inteiro";
  const shorts = rota.startsWith("/shorts");
  const semShorts = useFora().includes("shorts");
  const semTurbo = useFora().includes("turbo");
  // o Mímico só entra no menu da versão que tem o Mímico, e só depois de o servidor responder de verdade: na gratuita o
  // item nunca pisca nem aparece quando a pergunta falha (o useFora acima redesenha o painel quando a resposta chega)
  const temMimico = foraRespondeu() && !estaFora("mimico");
  // só a grátis se atualiza pelo GitHub (o mesmo sinal da tela Sobre); a paga atualiza pelo pacote dela
  const gratis = foraRespondeu() && estaFora("mimico");
  // a versão é a mais nova publicada? ao abrir e a cada 5 min (o servidor guarda a resposta: GitHub a cada 30 min, 5 se falhou)
  const [versao, setVersao] = useState(null);
  const lerVersao = () => api("/api/atualizacao/versao").then(setVersao, () => setVersao(SEM_CONFERIR));
  useEffect(() => {
    if (!gratis) return undefined;
    lerVersao();
    const t = setInterval(lerVersao, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [gratis]);
  const [atualizacao, setAtualizacao] = useState("");
  const buscando = atualizacao === "Buscando no GitHub…";
  const buscarAtualizacao = () => {
    setJeito("inteiro");  // a resposta só aparece com a barra aberta; sem guardar: ao recarregar volta o jeito escolhido
    setAtualizacao("Buscando no GitHub…");
    api("/api/atualizacao/buscar", {}).then(r => { setAtualizacao(r.msg); lerVersao(); }, e => setAtualizacao(`Não consegui buscar: ${e.message}`));
  };
  const em = (...ps) => ps.some(x => rota === x || rota.startsWith(x + "/"));
  const item = (...ps) => ({ className: em(...ps) ? "menu-item ativo" : "menu-item", "aria-current": em(...ps) ? "page" : undefined });

  useEffect(() => { setPlacaAberta(false); }, [rota]); // o balão da placa fecha ao trocar de tela

  useLayoutEffect(() => {
    const p = ref.current;
    // na abertura o painel já nasce no jeito guardado, sem animar
    if (primeira.current && p) p.style.transition = "none";
    document.body.classList.toggle("painel-inteiro", inteiro);
    document.body.classList.toggle("painel-compacto", !inteiro);
    if (primeira.current && p) { void p.offsetHeight; p.style.transition = ""; }
    primeira.current = false;
  }, [inteiro]);

  const trocar = () => {
    const novo = inteiro ? "compacto" : "inteiro";
    setJeito(novo);
    try { localStorage.setItem(CHAVE, novo); } catch { /* sem localStorage o jeito vale só nesta aba */ }
  };


  const f = fila.dados, g = (f && f.gpu) || {};
  const nFila = f ? (f.projetos || []).filter(p => p.estado === "rodando").length + (f.tarefas || []).length + (f.mimico || []).length : 0;
  const semResposta = fila.erro && !f;
  const ponto = semResposta || g.fora_do_minimo ? "ponto atraso" : g.ocupada ? "ponto lilas" : "ponto";
  const estado = semResposta ? <><strong>Sem resposta</strong> · tentando de novo</>
    : !f ? <><strong>Carregando</strong> · conferindo a placa</>
    : g.fora_do_minimo ? <><strong>Placa fora do mínimo</strong> · só o estúdio</>
    : g.ocupada ? <><strong>Motor MORPH trabalhando</strong> · {tarefaPlaca(g)}</>
    : g.pc_fraco ? <><strong>Modo PC fraco</strong> · grava devagar</>
    : <><strong>Motor MORPH pronta</strong> · placa livre</>;

  return (
    <aside className="painel" aria-label="Painel do estúdio" ref={ref}>
      <a href="#/" className="marca" title="MOTOR MORPH · início" data-fn="barra_marca">
        <span className="marca-p" aria-hidden="true">P</span>
        <span className="marca-nome">Motor MORPH</span>
      </a>

      <button type="button" className="bt-painel" onClick={trocar} aria-expanded={inteiro}
        aria-label={inteiro ? "Recolher o painel" : "Expandir o painel"} title={inteiro ? "Recolher a barra" : "Abrir a barra"} data-fn="barra_recolher">
        {inteiro ? <PanelLeftClose className="ico" /> : <PanelLeftOpen className="ico" />}
      </button>

      <LayoutGroup id="seletor-estudio">
        <div className="segmentos seg-pilula" role="tablist" aria-label="Estúdio">
          <a href="#/" role="tab" aria-selected={!shorts} className={shorts ? "" : "ativo"}>
            {!shorts && <motion.span className="pilula" layoutId="pilula-estudio" transition={{ duration: 0.35, ease: CURVA }} />}
            <span className="seg-texto">Estúdio</span>
          </a>
          {/* versão sem Shorts: o endereço mostra a vitrine (texto, demonstração e o botão da página de vendas), ver App.jsx */}
          <a href="#/shorts" role="tab" aria-selected={shorts} className={shorts ? "ativo" : ""}
            title={semShorts ? "Shorts: só na versão Pro. Veja a demonstração." : "Estúdio de Shorts"} data-fn="barra_atalhos_telas">
            {shorts && <motion.span className="pilula" layoutId="pilula-estudio" transition={{ duration: 0.35, ease: CURVA }} />}
            <span className="seg-texto">Shorts</span>
          </a>
        </div>
      </LayoutGroup>

      <nav className="menu" aria-label="Menu principal">
        <motion.a {...HOVER} href="#/" className={rota === "/" ? "menu-item ativo" : "menu-item"} aria-current={rota === "/" ? "page" : undefined} title="Central" data-fn="barra_central">
          <Mov><House className="ico" /></Mov>Início
        </motion.a>
        <motion.button {...HOVER} type="button" className="menu-item" onClick={() => window.dispatchEvent(new Event("motor_morph:procurar"))}
          title="Procurar projetos, blocos, ações, estilos, vozes e telas (Ctrl K)" data-fn="barra_procurar">
          <Mov><Search className="ico" /></Mov>Procurar
        </motion.button>
        <motion.a {...HOVER} href={hrefDe("/projetos")} {...item("/projetos")} title="Projetos: todos os seus vídeos e pastas" data-fn="barra_projetos">
          <Mov><Video className="ico" /></Mov>Projetos
        </motion.a>
        <motion.a {...HOVER} href="#/estilos" {...item("/estilos", "/bibliotecas/motion")} title="Bibliotecas de motion" data-fn="barra_atalhos_telas">
          <Mov><Layers className="ico" /></Mov>Estilos
        </motion.a>
        <motion.a {...HOVER} href={hrefDe("/oraculo")} {...item("/oraculo")} title="Oráculo: canais, conteúdos, agenda, notas e logins" data-fn="oraculo_botao_motor_morph">
          <Mov><Eye className="ico" /></Mov>Oráculo
        </motion.a>
        <motion.a {...HOVER} href={hrefDe("/cidade")} {...item("/cidade")} title="Cidade Motor MORPH: as ruas, as casas e o que cada moradora faz agora" data-fn="barra_atalhos_telas">
          <Mov><Castle className="ico" /></Mov>Cidade
        </motion.a>
        <motion.a {...HOVER} href={hrefDe("/voz")} {...item("/voz")} title="Vozes" data-fn="barra_atalhos_telas">
          <Mov><Mic className="ico" /></Mov>Vozes
        </motion.a>
        <motion.a {...HOVER} href={hrefDe("/geracao-ia")} {...item("/geracao-ia")} title="Geração de IA: imagens e vídeos feitos nos sites, pela extensão" data-fn="barra_geracao_ia">
          <Mov><Sparkles className="ico" /></Mov>Geração de IA
        </motion.a>
        {/* versão sem o Turbo: leva à vitrine (App.jsx; "turbo" em FORA_FREE), sem prometer que ele chega nela */}
        {semTurbo ? (
          <motion.a {...HOVER} href={hrefDe("/turbo")} {...item("/turbo")} className={`${item("/turbo").className} turbo`} title="Turbo: em breve na versão Pro.">
            <Mov><Zap className="ico" /></Mov>Turbo<span className="selo selo-breve" style={{ marginLeft: "auto" }}>em breve na Pro</span>
          </motion.a>
        ) : (
          <span className="menu-item turbo em-breve" aria-disabled="true">
            <Zap className="ico" />Turbo<span className="selo selo-breve">em breve</span>
          </span>
        )}
        {/* abaixo do Turbo: é o lugar que ele marcou na foto do menu (08/12) */}
        {temMimico && (
          <motion.a {...HOVER} href={hrefDe("/mimico")} {...item("/mimico")} title="Mímico: copiar o estilo de um vídeo" data-fn="barra_mimico">
            <Mov><Copy className="ico" /></Mov>Mímico
            {f && (f.mimico || []).length > 0 && <span className="ponto lilas" role="img" aria-label="trabalhando agora" title="O Mímico está trabalhando agora" style={{ marginLeft: "auto" }} />}
          </motion.a>
        )}
      </nav>

      <div className="placa-bloco">
        <button type="button" className="status-placa" aria-expanded={placaAberta} aria-controls="placa-detalhes"
          onClick={() => setPlacaAberta(a => !a)} title={fila.erro || g.aviso || "Placa de vídeo: livre ou o que roda nela"} data-fn="rodape_placa">
          <span className={ponto}></span>
          <span>{estado}</span>
        </button>
        <AnimatePresence initial={false}>
          {placaAberta && (
            <motion.div id="placa-detalhes" className="placa-detalhes" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: CURVA }}>
              <Rodape fila={fila} config={config} nFila={nFila} movimento={movimento} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {inteiro && <PainelListas fila={fila} temMimico={temMimico} />}

      <div className="painel-pe">
        <motion.a {...HOVER} href={hrefDe("/fila")} {...item("/fila")} title="Fila e pendências" data-fn="barra_fila">
          <Mov><ListTodo className="ico" /></Mov>Fila e pendências{nFila ? <span className="conta">{nFila}</span> : null}
        </motion.a>
        <motion.a {...HOVER} href={hrefDe("/guia")} {...item("/guia")} title="Ajuda" data-fn="barra_ajuda">
          <Mov><LifeBuoy className="ico" /></Mov>Ajuda
        </motion.a>
        {gratis && (
          <motion.button {...HOVER} type="button" className="menu-item" onClick={() => abrirConserte()}
            title="Conserte o MOTOR MORPH: confere o seu PC e oferece consertos que você confirma" data-fn="conserte_o_motor_morph">
            <Mov><Wrench className="ico" /></Mov>Conserte o MOTOR MORPH
          </motion.button>
        )}
        {gratis && (
          <motion.button {...HOVER} type="button" className="menu-item" onClick={buscarAtualizacao} disabled={buscando}
            title={atualizacao || (versao && versao.msg) || "Buscar atualização: confere o GitHub e, se houver versão nova, atualiza"} data-fn="buscar_atualizacao_gratis">
            <Mov><RefreshCw className="ico" /></Mov>Buscar atualização
            {versao && versao.estado === "nova" && <span className="ponto lilas" role="img" aria-label="versão nova disponível" style={{ marginLeft: "auto" }} />}
          </motion.button>
        )}
        {gratis && (atualizacao || versao) && (
          <p className="texto-2 so-inteiro painel-aviso" role="status" title={versao ? versao.msg : undefined} data-fn="versao_confere_sozinho">
            {atualizacao || VERSAO_CURTA[versao.estado] || versao.msg}
          </p>
        )}
        <motion.a {...HOVER} href={hrefDe("/ajustes")} {...item("/ajustes")} title="Ajustes" data-fn="barra_ajustes">
          <Mov><SlidersHorizontal className="ico" /></Mov>Ajustes
        </motion.a>
      </div>
    </aside>
  );
}

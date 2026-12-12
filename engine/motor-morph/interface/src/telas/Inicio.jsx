// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { AlignLeft, ArrowUp, ChevronDown, Clapperboard, ExternalLink, Film, Info, LifeBuoy, Play, Plus, Scissors, Shapes, Smartphone, Sparkles, Video } from "lucide-react";
import { api } from "../api.js";
import { abrirAtual, hrefDe } from "../rota.js";
import { semSinal } from "./projeto/comum.js";
import AVATAR from "../estilo/marca/pandorinha-avatar.png";
import FaixaPreparo from "./preparo/FaixaPreparo.jsx";
import CartaoConfiguracoes from "./preparo/CartaoConfiguracoes.jsx";

const CURVA = [0.2, 0.7, 0.2, 1];
const CASCATA = { initial: "fora", animate: "dentro", variants: { dentro: { transition: { staggerChildren: 0.04 } } } };
const ITEM = { variants: { fora: { opacity: 0, y: 6 }, dentro: { opacity: 1, y: 0, transition: { duration: 0.3, ease: CURVA } } } };
const SOBE = { whileHover: { y: -2 }, whileFocus: { y: -2 }, transition: { duration: 0.18 } };
const TONS = ["tom-ambar", "tom-noite", "tom-coral", "tom-roxo"];
const ETAPA_NOME = { plano_personagem: "personagem", cenas_claude: "cenas", render_personagem: "render", idiomas: "idiomas", trechos: "trechos",
  analise: "análise", plano: "plano das cenas", render_recorte: "render", lado_a_lado: "comparação", motor_pessoal: "animação", blocos3d: "animação 3D (Blocos)",
  roteiro: "roteiro", voz: "voz", tempos: "tempos", direcao: "direção", midia: "mídia", legenda: "legenda", render_cenas: "render",
  montagem: "montagem", miniatura: "miniatura", fonte: "vídeo", transcricao: "transcrição", momentos: "cortes", render_cortes: "cortes", animado: "animação" };
// a mesma régua de abrir-pedido em app.js: pedido que fala de Shorts ou cortes vai para os Shorts, sem IA
const CURTO = /\b(shorts?|corte|cortes|tiktok|reels?|vertical|curiosidade|educa\w*|podcast)\b/i;
const fmt = n => Number(n || 0).toLocaleString("pt-BR");
const seg = s => { s = Math.max(0, Math.round(+s || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const ehShort = p => !!p && (p.formato === "9:16" || ["cortes", "recorte"].includes(p.modo));
const frase = p => p.estado === "rodando" ? (ETAPA_NOME[p.etapa_atual] || "produzindo") + " em andamento" + semSinal(p)
  : p.estado === "falhou" ? "parou em " + (ETAPA_NOME[p.falhou_em] || "uma etapa")
  : p.estado === "pronto" ? "pronto" : p.falta ? (ETAPA_NOME[p.falta] || "próxima etapa") + " esperando você" : "rascunho";
const lerAuto = () => { try { return localStorage.getItem("motor_morph_auto_novo") === "1"; } catch { return false; } };

// mesmo lugar que a tela atual abre para cada projeto (P.inicio em app.js)
function destino(p) {
  const n = encodeURIComponent(p.nome);
  if (p.modo === "cortes" || p.modo === "recorte") return hrefDe(`/p/${n}/cortes`);
  if (ehShort(p)) return hrefDe(`/p/${n}/curiosidades`);
  const producao = ["direcao", "midia", "legenda", "render_cenas", "montagem", "tempos", "animado", "plano_personagem", "render_personagem"].includes(p.falta)
    || (p.estado === "rodando" && p.ultima_ok && p.ultima_ok !== "roteiro");
  const et = p.estado === "pronto" ? "entrega" : producao ? "producao" : p.falta === "voz" || p.ultima_ok === "roteiro" ? "voz" : p.chars ? "roteiro" : "ideia";
  return hrefDe(`/p/${n}/${et}`);
}

// "quero um vídeo longo sobre X" vira o tema "X", sem IA (P.temaDoPedido em app.js)
function temaDoPedido(t) {
  const s = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
  const verbo = /^(?:eu )?(?:quero|queria|gostaria de|preciso de|fa[zç]a?|fazer|cri[ae]r?|produz(?:a|ir)?|mont[ae]r?)(?: (?:fazer|criar|produzir|montar|ter))? /i;
  const video = /^(?:um |uma )?(?:v[íi]deo|document[áa]rio)(?: (?:longo|grande|completo))?(?: (?:sobre|de|do|da|dos|das|explicando|contando))? /i;
  const et = (/^[^:]{1,30}: /.exec(s) || [""])[0];
  let r = s.slice(et.length);
  if (verbo.test(r) || video.test(r)) r = r.replace(verbo, "").replace(video, "");
  r = r.replace(/[.!…]+$/, "").trim();
  return r ? et + r[0].toUpperCase() + r.slice(1) : t.trim();
}

function Feitos({ fila, aoComecar }) {
  const [aberto, setAberto] = useState(true);
  const ps = ((fila.dados && fila.dados.projetos) || []).filter(p => p.estado === "pronto" && !p.arquivado)
    .sort((a, b) => (b.atualizado || "").localeCompare(a.atualizado || ""));
  const grupos = [["Vídeos longos", ps.filter(p => !ehShort(p)), false], ["Shorts", ps.filter(ehShort), true]].filter(g => g[1].length);
  let corpo;
  if (!fila.dados) corpo = (
    <div className="vazio">
      <p role={fila.erro ? "alert" : undefined}>{fila.erro ? "Os vídeos prontos: ainda não disponível." : "Carregando…"}</p>
      {fila.erro && <button type="button" className="bt bt-pequeno" onClick={fila.recarregar}>Tentar de novo</button>}
    </div>
  );
  else if (!ps.length) corpo = (
    <div className="vazio">
      <span className="vazio-ico"><Film className="ico" /></span>
      <h3>Nenhum vídeo pronto ainda</h3>
      <p>Quando o primeiro ficar pronto, ele aparece aqui. Que tal pedir agora?</p>
      <button type="button" className="bt bt-principal" onClick={aoComecar}>Fazer o primeiro vídeo</button>
    </div>
  );
  else corpo = (
    <div className={grupos.length === 1 ? "feitos-grupos um" : "feitos-grupos"}>
      {grupos.map(([rotulo, lista, vertical]) => (
        <div className="grupo" key={rotulo}>
          <span className="rotulo">{rotulo}</span>
          <motion.div className={vertical ? "grupo-minis vertical" : "grupo-minis"} {...CASCATA}>
            {lista.slice(0, vertical ? 3 : 4).map((p, i) => (
              <motion.a key={p.nome} {...ITEM} href={destino(p)} className="video" title={`${p.titulo || p.nome} · abre a entrega`}>
                <span className={`${vertical ? "mini-916" : "mini-169"} ${TONS[i % TONS.length]}`}>
                  <span className="mini-play"><span><Play className="ico ico-p" /></span></span>
                  {p.minutos ? <span className="mini-duracao">{seg(p.minutos * 60)}</span> : null}
                </span>
                <span className="video-titulo reticencias">{p.titulo || p.nome}</span>
                <span className="video-meta">{vertical ? "Short" : "Longo"}{p.chars ? ` · ${fmt(p.chars)} caracteres` : ""}</span>
              </motion.a>
            ))}
          </motion.div>
          {lista.length > (vertical ? 3 : 4) && <a className="texto-p feitos-mais" href={hrefDe("/projetos")} title="Pastas e projetos">Ver todos os {lista.length}</a>}
        </div>
      ))}
    </div>
  );
  return (
    <section className="feitos" aria-label="Feitos no MOTOR MORPH">
      <div className="cartao-cab">
        <button type="button" className="feitos-bt" aria-expanded={aberto} aria-controls="feitos-corpo" onClick={() => setAberto(a => !a)}>
          Feitos no MOTOR MORPH<ChevronDown className="ico" />
        </button>
        <span className="texto-p feitos-dica"><ExternalLink className="ico ico-p" />Clique para abrir</span>
      </div>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div id="feitos-corpo" className="feitos-corpo" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: CURVA }}>
            {corpo}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export default function Inicio({ fila, config }) {
  const [texto, setTexto] = useState("");
  const [auto, setAuto] = useState(lerAuto);
  const [forcado, setForcado] = useState(null);
  const [fora, setFora] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const caixa = useRef(null);
  const arquivo = useRef(null);
  const [anexos, setAnexos] = useState([]);

  // só texto, lido aqui no navegador; o servidor guarda até 3, 120.000 caracteres cada
  const anexar = async e => {
    const lista = Array.from(e.target.files || []);
    e.target.value = "";
    const novos = [];
    for (const f of lista) {
      if (!/\.(txt|md|srt)$/i.test(f.name)) { setErro(`"${f.name}" não é de texto. Anexe só .txt, .md ou .srt.`); continue; }
      if (anexos.length + novos.length >= 3) { setErro("Dá para anexar no máximo 3 arquivos."); break; }
      try { novos.push({ nome: f.name, texto: (await f.text()).slice(0, 120000) }); }
      catch { setErro(`Não consegui ler "${f.name}".`); }
    }
    if (novos.length) setAnexos(x => [...x, ...novos]);
  };

  // versão sem Shorts (GET /api/beta/cortes): o pedido vira sempre vídeo longo, como na tela atual
  useEffect(() => { api("/api/beta/cortes").then(r => setFora((r.fora || []).includes("shorts"))).catch(() => {}); }, []);

  // "animado" (vídeo 100% animado, 16:9) vem em toda versão: só vale quando a pessoa escolhe a aba
  const formato = forcado === "animado" ? "animado" : fora ? "longo" : forcado || (CURTO.test(texto) ? "short" : "longo");
  const selo = config.dados && config.dados.inteligencia && config.dados.inteligencia.selo;
  const cont = ((fila.dados && fila.dados.projetos) || []).filter(p => p.estado !== "pronto" && !p.arquivado)
    .sort((a, b) => (b.atualizado || "").localeCompare(a.atualizado || "")).slice(0, 5);

  const trocarAuto = lig => {
    setAuto(lig);
    try { localStorage.setItem("motor_morph_auto_novo", lig ? "1" : "0"); } catch { /* sem localStorage a escolha vale só agora */ }
  };

  const enviar = async () => {
    const t = texto.trim();
    if (enviando) return;
    if (formato === "animado") {  // abre a tela dos estilos animados, com o pedido (se houver) já no lugar
      try { sessionStorage.setItem("motor_morph_pedido", t); } catch { /* sem sessionStorage a tela abre com o tema vazio */ }
      abrirAtual("/novo/animado");
      return;
    }
    if (!t) {
      if (caixa.current) caixa.current.focus();
      setErro(fora ? "Escreva o pedido do vídeo antes de enviar." : "Escreva o pedido ou escolha Vídeo longo ou Shorts.");
      return;
    }
    setErro("");
    if (formato === "short") {
      try { sessionStorage.setItem("motor_morph_pedido", t); } catch { /* sem sessionStorage o Estúdio de Shorts abre vazio */ }
      abrirAtual(/\b(corte|cortes|podcast)\b/i.test(t) ? "/shorts?c=cortes" : "/shorts");
      return;
    }
    setEnviando(true);
    try {
      // pedido grande (briefing ou roteiro colado): o tema vem da 1ª frase e o texto inteiro vira o Ângulo
      const longo = t.length > 160;
      const tema = temaDoPedido(longo ? (t.split(/(?<=[.!?…])\s|\n/)[0] || t) : t);
      const titulo = tema.length > 140 ? tema.slice(0, 139).replace(/\s+\S*$/, "") + "…" : tema;
      const n = await api("/api/projetos", { titulo, ...(longo ? { texto: t.slice(0, 2000) } : {}), formato: "16:9", caracteres: 10000, iniciar: false, revisao: auto ? "direto" : "parar", ...(anexos.length ? { referencias: anexos.map(a => a.texto) } : {}) });
      await api(`/api/chat/${encodeURIComponent(n.nome)}/anotar`, { texto: t, quem: "voce" }).catch(() => {});
      abrirAtual(`/p/${encodeURIComponent(n.nome)}/ideia`);
    } catch (e) {
      setErro("Não deu para criar o vídeo: " + (e.message || e));
      setEnviando(false);
    }
  };

  const balao = formato === "animado" ? "Vídeo 100% animado: você escolhe o estilo e eu desenho o vídeo inteiro por código."
    : formato === "short" ? "Pedido de Shorts: eu abro o Estúdio de Shorts com o seu texto."
    : auto ? "Eu pesquiso, escrevo, narro e monto. As pendências aparecem no fim, sem travar nada."
    : "Vou pesquisar, escrever e te mostro o roteiro antes de narrar.";

  return (
    <div className="inicio-col">
      <FaixaPreparo />
      <CartaoConfiguracoes />
      <div className="aviso-movimento" data-fn="suporte_aviso_inicio">
        <LifeBuoy className="ico ico-p" aria-hidden="true" />
        <span>{"Problemas com o MOTOR MORPH? Converse com o chat do MOTOR MORPH, que olha o seu PC e explica o que pode estar errado."}</span>
        <a className="bt bt-pequeno" href={hrefDe("/ajustes?secao=suporte")}>Abrir o chat de suporte</a>
      </div>
      <h1 className="titulo-cursivo">O que vamos criar hoje?</h1>

      <section className="pedido" aria-label="Novo pedido">
        <div className="pandorinha">
          <img src={AVATAR} alt="MOTOR MORPH" onError={e => { e.currentTarget.style.display = "none"; }} />
          <p className="balao">{balao}</p>
        </div>

        <div className="caixa-pedido">
          <div className="caixa-topo">
            <LayoutGroup id="inicio-formato">
              <div className="abas aba-desliza" role="tablist" aria-label="Formato do pedido">
                <button type="button" role="tab" aria-selected={formato === "longo"} className={formato === "longo" ? "aba ativo" : "aba"} onClick={() => setForcado("longo")}>
                  Vídeo longo{formato === "longo" && <motion.span className="aba-risco" layoutId="inicio-aba" transition={{ duration: 0.35, ease: CURVA }} />}
                </button>
                <button type="button" role="tab" aria-selected={formato === "animado"} className={formato === "animado" ? "aba ativo" : "aba"} onClick={() => setForcado("animado")}
                  title="16:9 · o vídeo inteiro desenhado por código, no estilo que você escolher" data-fn="longo_video_100_animado">
                  Vídeo 100% animado{formato === "animado" && <motion.span className="aba-risco" layoutId="inicio-aba" transition={{ duration: 0.35, ease: CURVA }} />}
                </button>
                <button type="button" role="tab" aria-selected={formato === "short"} className={formato === "short" ? "aba ativo" : "aba"} onClick={() => setForcado("short")}
                  disabled={fora} title={fora ? "Os Shorts não estão nesta versão." : "Pedido que fala de Shorts ou cortes já vem para cá sozinho"} data-fn="inicio_pedido_shorts">
                  Shorts{formato === "short" && <motion.span className="aba-risco" layoutId="inicio-aba" transition={{ duration: 0.35, ease: CURVA }} />}
                </button>
              </div>
            </LayoutGroup>
            <a className="chip" href={hrefDe("/inteligencia")} title={selo ? selo.detalhe || selo.texto || "" : "Inteligência"}>
              <Sparkles className="ico" />IA de texto: <strong>{selo ? selo.curto : "ainda não disponível"}</strong><ChevronDown className="ico seta" />
            </a>
          </div>

          <textarea ref={caixa} rows={3} maxLength={20000} aria-label="Pedido do vídeo" placeholder="Que vídeo você quer criar? Descreva do seu jeito…"
            value={texto} disabled={enviando}
            onChange={e => { setTexto(e.target.value); if (e.target.value.length >= 20000) setErro("O pedido vai até 20.000 caracteres. Um roteiro inteiro entra na etapa Roteiro do vídeo."); }}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }} />

          <div className="caixa-rodape">
            <div className="chips">
              <input ref={arquivo} type="file" accept=".txt,.md,.srt" multiple hidden onChange={anexar} />
              <button type="button" className="chip" onClick={() => arquivo.current && arquivo.current.click()} disabled={enviando || anexos.length >= 3}
                title="Anexar até 3 arquivos de texto (.txt, .md, .srt) como referência" data-fn="inicio_anexo">
                <Plus className="ico" />Anexar arquivo
              </button>
              {anexos.map((a, i) => (
                <span className="chip" key={a.nome + i} title={`${a.nome} · ${fmt(a.texto.length)} caracteres`}>
                  <span className="reticencias">{a.nome}</span>
                  <button type="button" className="bt bt-pequeno bt-fantasma" aria-label={`Tirar ${a.nome}`} onClick={() => setAnexos(x => x.filter((_, j) => j !== i))}>Tirar</button>
                </span>
              ))}
              <LayoutGroup id="inicio-producao">
                <div className="segmentos seg-mini seg-pilula" role="group" aria-label="Como a produção anda">
                  <button type="button" className={auto ? "ativo" : ""} aria-pressed={auto} onClick={() => trocarAuto(true)}
                    title="O vídeo sai inteiro, sem parar. As pendências aparecem no fim, na Revisão, sem travar nada." data-fn="chave_automatico">
                    {auto && <motion.span className="pilula" layoutId="inicio-producao-pilula" transition={{ duration: 0.35, ease: CURVA }} />}
                    <span className="seg-texto">100% automático</span>
                  </button>
                  <button type="button" className={auto ? "" : "ativo"} aria-pressed={!auto} onClick={() => trocarAuto(false)}
                    title="Para no roteiro, em cada bloco e antes da montagem para você conferir." data-fn="chave_automatico">
                    {!auto && <motion.span className="pilula" layoutId="inicio-producao-pilula" transition={{ duration: 0.35, ease: CURVA }} />}
                    <span className="seg-texto">Passo a passo</span>
                  </button>
                </div>
              </LayoutGroup>
              {formato === "longo" && <span className="texto-p" title="Tamanho de partida do roteiro; muda na etapa Tamanho do vídeo"><AlignLeft className="ico ico-p" />Roteiro de partida: 10.000 caracteres</span>}
            </div>
            <button type="button" className="bt-enviar" aria-label="Enviar pedido" onClick={enviar} disabled={enviando} data-fn="inicio_pedido">
              <ArrowUp className="ico" />
            </button>
          </div>
        </div>

        {erro ? <p className="dica dica-erro" role="alert"><Info className="ico ico-p" />{erro}</p>
          : <p className="dica"><Info className="ico ico-p" />{enviando ? "Criando o vídeo…" : formato === "animado" ? "Enviar abre os estilos de vídeo animado, com o seu pedido."
            : formato === "short" ? "Enviar abre o Estúdio de Shorts com o seu pedido." : "Enviar cria o vídeo e abre a Ideia dele, para você conferir antes de produzir."}</p>}
      </section>

      <motion.nav className="portas-inicio" aria-label="Ou comece por um formato" {...CASCATA}>
        <motion.a {...ITEM} {...SOBE} className="cartao compacto interativo porta-inicio" href={hrefDe("/novo/longo")} title="Vídeo longo" data-fn="inicio_porta_longo">
          <Video className="ico" /><strong>Vídeo longo</strong><span className="texto-p">16:9 · documentário, ensaio, história</span>
        </motion.a>
        <motion.a {...ITEM} {...SOBE} className="cartao compacto interativo porta-inicio" href={hrefDe("/novo/animado")} title="Vídeo 100% animado: escolha o estilo e conte a ideia" data-fn="inicio_porta_animado">
          <Shapes className="ico" /><strong>Vídeo 100% animado</strong><span className="texto-p">16:9 · o vídeo inteiro desenhado por código</span>
        </motion.a>
        {/* versão sem Shorts e Cortes: a porta continua viva e abre a vitrine da função (App.jsx troca a tela pela vitrine) */}
        <motion.a {...ITEM} {...SOBE} className="cartao compacto interativo porta-inicio"
          href={hrefDe("/shorts")} title={fora ? "Shorts: só na versão Pro. Veja a demonstração." : "Estúdio de Shorts"} data-fn="inicio_porta_shorts">
          <Smartphone className="ico" /><strong>Shorts</strong><span className="texto-p">9:16 · do zero ou cortes de um vídeo</span>
          {fora && <span className="selo">só na versão Pro</span>}
        </motion.a>
        <motion.a {...ITEM} {...SOBE} className="cartao compacto interativo porta-inicio"
          href={fora ? "#/cortes" : hrefDe("/shorts?c=cortes")} title={fora ? "Cortes: só na versão Pro. Veja a demonstração." : "Cortes: abre a frente de cortes no Estúdio de Shorts"} data-fn="inicio_porta_cortes">
          <Scissors className="ico" /><strong>Cortes</strong><span className="texto-p">9:16 · Shorts tirados de um vídeo seu</span>
          {fora && <span className="selo">só na versão Pro</span>}
        </motion.a>
        <motion.span {...ITEM} className="cartao compacto porta-inicio em-breve" aria-disabled="true" data-fn="inicio_porta_filmagem">
          <Clapperboard className="ico" /><strong>Filmagem narrada</strong><span className="selo selo-breve">em breve</span>
        </motion.span>
      </motion.nav>

      <section className="continuar" aria-label="Continuar de onde parei">
        <div className="cartao-cab">
          <h2>Continuar</h2>
          <a className="texto-p" href={hrefDe("/projetos")} title="Pastas e projetos" data-fn="inicio_continuar">Ver todos os projetos</a>
        </div>
        {cont.length ? (
          <motion.div className="linhas" {...CASCATA}>
            {cont.map(p => (
              <motion.a key={p.nome} {...ITEM} className="linha" href={destino(p)} title={`${p.titulo || p.nome} `} data-fn="inicio_continuar">
                <span className="selo">{ehShort(p) ? "Short" : "Longo"}</span>
                <span className="linha-texto"><span className="linha-titulo">{p.titulo || p.nome}</span><span className="linha-meta">{frase(p)}</span></span>
              </motion.a>
            ))}
          </motion.div>
        ) : (
          <p className="texto-p">{!fila.dados ? (fila.erro ? "Os vídeos em andamento: ainda não disponível." : "Carregando…") : "Nenhum vídeo pela metade. Os que você começar aparecem aqui."}</p>
        )}
      </section>

      <Feitos fila={fila} aoComecar={() => { if (caixa.current) caixa.current.focus(); }} />

      <section className="cartao compacto secretaria em-breve" aria-label="Secretária" aria-disabled="true">
        <div className="cartao-cab">
          <span className="rotulo">Secretária · hoje</span>
          <span className="selo selo-breve">em breve</span>
        </div>
        <p className="texto-p">Os lembretes do dia ainda não estão disponíveis aqui.</p>
      </section>
    </div>
  );
}

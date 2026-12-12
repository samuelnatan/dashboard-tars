// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import "../estilo/estilos.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { BookOpen, Info, Layers, Plus, RefreshCw, Search, TriangleAlert, X } from "lucide-react";
import Galeria from "./estilos/Galeria.jsx";
import Ficha from "./estilos/Ficha.jsx";
import Aplicar from "./estilos/Aplicar.jsx";
import { conferirRepos, familia, lerGuia, serve, useEstilos, useMimico } from "./estilos/dados.js";
import { hrefDe } from "../rota.js";
import { estaFora } from "../dados.js";
import { useRota } from "../rota.js";

const CURVA = [0.2, 0.7, 0.2, 1];
const CHAVE_FAIXA = "motor_morph.faixa.estilos";
const FRASES = { "": "Escolha o seu estilo.", "16:9": "Para o vídeo longo.", "9:16": "Para os Shorts." };
const SITUACAO = { em_dia: "em dia", novidade: "tem novidade", sem_resposta: "sem resposta" };
const fmt = n => Number(n || 0).toLocaleString("pt-BR");
const chaveFam = e => e.familia || "_outros";
const lerFaixa = () => { try { return localStorage.getItem(CHAVE_FAIXA) !== "fechada"; } catch { return true; } };

function JanelaGuia({ guia, fechar }) {
  const bt = useRef(null);
  useEffect(() => {
    if (bt.current) bt.current.focus();
    const tecla = ev => { if (ev.key === "Escape") fechar(); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [fechar]);
  return (
    <div className="janela-fundo" onClick={ev => { if (ev.target === ev.currentTarget) fechar(); }}>
      <div className="janela larga" role="dialog" aria-modal="true" aria-labelledby="guia-titulo">
        <div className="janela-topo">
          <h2 id="guia-titulo">{guia.nome} · guia do estilo</h2>
          <button ref={bt} type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Fechar o guia" onClick={fechar}><X className="ico ico-p" /></button>
        </div>
        <div className="janela-corpo">
          {guia.erro ? <p className="dica-erro" role="alert">Não deu para abrir o guia: {guia.erro}</p>
            : guia.texto == null ? <p className="texto-2">Carregando…</p>
            : <pre className="guia-texto">{guia.texto}</pre>}
        </div>
      </div>
    </div>
  );
}

function Animacao({ ir }) {
  // versão sem os Shorts: os estilos de animação são os motores 3D deles, então a aba diz isso e aponta os estilos que vêm
  if (estaFora("shorts")) {
    return (
      <div className="vazio">
        <span className="vazio-ico"><Layers className="ico" /></span>
        <h3>Estilos de animação: só na versão Pro</h3>
        <p>São os motores de animação 3D do Estúdio de Shorts, que fazem parte da versão Pro. Um deles, o História de palito, já vem nesta versão: no Início, escolha “Vídeo 100% animado”. Os estilos de motion desta versão estão todos na aba Biblioteca de motion.</p>
        <button type="button" className="bt bt-principal" onClick={ir}>Ver a Biblioteca de motion</button>
        <span className="chip em-breve" aria-disabled="true" data-fn="es_3d_educativo_lowpoly">3D educativo <span className="selo selo-breve">em breve</span></span>
      </div>
    );
  }
  return (
    <div className="vazio">
      <span className="vazio-ico"><Layers className="ico" /></span>
      <h3>Estilos de animação: ainda não disponível aqui</h3>
      <p>Esta tela ainda não recebe do servidor a lista dos estilos de animação. A Biblioteca de motion já está completa.</p>
      <button type="button" className="bt bt-principal" onClick={ir}>Ver a Biblioteca de motion</button>
      <span className="chip em-breve" aria-disabled="true" data-fn="es_3d_educativo_lowpoly">3D educativo <span className="selo selo-breve">em breve</span></span>
    </div>
  );
}

export default function Estilos() {
  const reduz = useReducedMotionConfig();
  const { lista, capas, erro, carregar, favs, favoritar, gerarPrevia } = useEstilos();
  const { estudos, erroMimico, carregarMimico } = useMimico();
  const { rota, query } = useRota();
  const alvoFixo = query.get("p") || "";
  const [aba, setAba] = useState("motion");
  const [faixa, setFaixa] = useState(lerFaixa);
  const [busca, setBusca] = useState("");
  const [fam, setFam] = useState("");
  const [formato, setFormato] = useState("");
  const [soFav, setSoFav] = useState(false);
  const [soMim, setSoMim] = useState(false);
  const [soInteira, setSoInteira] = useState(false);
  const [soPorCima, setSoPorCima] = useState(false);
  const [aplicando, setAplicando] = useState(null);
  const [sel, setSel] = useState(null);
  const [gerando, setGerando] = useState(null);
  const [aviso, setAviso] = useState("");
  const [guia, setGuia] = useState(null);
  const [repos, setRepos] = useState({ texto: "Repositórios dos estilos", ocupado: false, detalhe: "" });
  const fecharGuia = useCallback(() => setGuia(null), []);
  const fecharAplicar = useCallback(() => setAplicando(null), []);
  // como a tela atual: ?e= abre a ficha do estilo e ?busca= já filtra (o Mímico manda as duas)
  useEffect(() => {
    const q = new URLSearchParams(rota.split("?")[1] || "");
    if (q.get("e")) setSel(q.get("e"));
    if (q.get("busca")) setBusca(q.get("busca"));
  }, [rota]);
  const pilula = { duration: reduz ? 0 : 0.35, ease: CURVA };

  const q = busca.trim().toLowerCase();
  const mim = estudos || {};
  const base = useMemo(() => (lista || []).filter(e => serve(e, formato) && (!soFav || favs.includes(e.id))
    && (!soMim || !!(estudos || {})[e.id])
    && (!soInteira || (e.uso && e.uso.inteiras > 0)) && (!soPorCima || (e.uso && e.uso.por_cima > 0))), [lista, formato, soFav, favs, soMim, estudos, soInteira, soPorCima]);
  const nMim = (lista || []).filter(e => mim[e.id]).length;
  const vis = useMemo(() => base.filter(e => (!fam || chaveFam(e) === fam)
    && (!q || `${e.nome} ${e.id} ${e.resumo || ""}`.toLowerCase().includes(q))), [base, fam, q]);
  const fams = useMemo(() => {
    const nome = {};
    base.forEach(e => { nome[chaveFam(e)] = familia(e); });
    return Object.keys(nome).sort((a, b) => nome[a].localeCompare(nome[b])).map(k => [k, nome[k], base.filter(e => chaveFam(e) === k).length]);
  }, [base]);
  const atual = (lista || []).find(e => e.id === sel) || vis[0] || null;
  const nomeFam = (fams.find(x => x[0] === fam) || [])[1];
  const frase = soFav ? "Os seus preferidos." : soMim ? "Os seus estilos do Mímico." : nomeFam ? `${nomeFam}.` : FRASES[formato];

  const trocarFaixa = aberta => {
    setFaixa(aberta);
    try {
      if (aberta) localStorage.removeItem(CHAVE_FAIXA);
      else localStorage.setItem(CHAVE_FAIXA, "fechada");
    } catch { /* sem localStorage a escolha vale só agora */ }
  };
  const escolher = id => { setSel(id); setAviso(""); };

  const gerar = async () => {
    if (!atual || gerando) return;
    setGerando(atual.id);
    setAviso("");
    try { await gerarPrevia(atual); } catch (e) { setAviso("Não deu para gravar a demonstração: " + (e.message || e)); } finally { setGerando(null); }
  };

  const abrirGuia = async () => {
    if (!atual) return;
    const nome = atual.nome;
    setGuia({ nome, texto: null });
    try {
      const g = await lerGuia(atual.id);
      setGuia({ nome, texto: g.texto || "Este guia está vazio." });
    } catch (e) { setGuia({ nome, erro: e.message || String(e) }); }
  };

  const conferir = async () => {
    setRepos({ texto: "Repositórios dos estilos · conferindo na internet…", ocupado: true, detalhe: "" });
    try {
      const r = await conferirRepos();
      const rs = r.repos || [];
      const fim = !rs.length ? "nenhum repositório clonado nesta instalação" : r.novidades ? `${r.novidades} com novidade na internet` : "tudo em dia com a internet";
      setRepos({ texto: "Repositórios dos estilos · " + fim, ocupado: false,
        detalhe: rs.map(x => `${x.nome}: ${SITUACAO[x.situacao] || x.situacao} (aqui: ${x.data_local || "?"})`).join("\n") });
    } catch (e) {
      setRepos({ texto: "Repositórios dos estilos · não deu para conferir: " + (e.message || e), ocupado: false, detalhe: "" });
    }
  };

  const subtitulo = aba === "animacao" ? (estaFora("shorts") ? "Os estilos de animação fazem parte da versão Pro" : "A lista dos estilos de animação ainda não está disponível aqui")
    : lista ? `${fmt(lista.length)} estilos de motion${vis.length !== lista.length ? ` · ${fmt(vis.length)} neste filtro` : ""}`
    : erro ? "Contagem ainda não disponível" : "Carregando…";

  return (
    <div className="conteudo tela-estilos">
      <header className="topo-tela">
        <div>
          <h1 className="titulo-cursivo">Estilos</h1>
          <p className="subtitulo">{subtitulo}</p>
        </div>
        <div className="fila acoes-topo">
          <button type="button" className="bt bt-fantasma bt-icone" aria-label="O que esta tela faz" title="O que esta tela faz" aria-expanded={faixa} onClick={() => trocarFaixa(!faixa)}>
            <Info className="ico" />
          </button>
          {/* versão sem o Turbo: o endereço mostra a vitrine (App.jsx), o servidor recusa a importação */}
          <a href={hrefDe("/estilos/importar")} className="bt" data-fn="es_estilo_novo_soltando_a_pasta"
            title={estaFora("turbo") ? "Importar estilo: só na versão Pro. Veja a demonstração." : "Trazer um estilo novo: solte o .zip ou a pasta dele"}>
            <Plus className="ico" />Importar estilo{estaFora("turbo") && <span className="selo">só na Pro</span>}
          </a>
        </div>
      </header>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div className="faixa-caixa" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduz ? 0 : 0.3, ease: CURVA }}>
            <div className="faixa">
              <BookOpen className="ico" />
              <p><strong>O que esta tela faz:</strong> aqui fica a Biblioteca de motion (os efeitos por cima das cenas). Escolha um estilo, veja a ficha e use num vídeo{estaFora("shorts") ? "" : " ou num Short"}.</p>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Fechar esta explicação" title="Fechar esta explicação" onClick={() => trocarFaixa(false)}>
                <X className="ico ico-p" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="abas-linha">
        <LayoutGroup id="estilos-abas">
          <div className="abas aba-desliza" role="tablist" aria-label="Tipo de estilo">
            {[["animacao", "Estilos de animação", null], ["motion", "Biblioteca de motion", lista ? lista.length : null]].map(([k, t, n]) => (
              <button key={k} type="button" role="tab" id={`aba-${k}`} aria-selected={aba === k} aria-controls="estilos-painel"
                className={aba === k ? "aba ativo" : "aba"} onClick={() => setAba(k)} data-fn={k === "motion" ? "es_galeria" : undefined}>
                {t}{n != null && <span className="conta-aba">{fmt(n)}</span>}
                {k === "animacao" && estaFora("shorts") && <span className="selo">só na Pro</span>}
                {aba === k && <motion.span className="aba-risco" layoutId="estilos-aba-risco" transition={pilula} />}
              </button>
            ))}
          </div>
        </LayoutGroup>
        {aba === "motion" && (
          <label className="busca">
            <Search className="ico ico-p" />
            <input className="campo" type="search" placeholder="Buscar estilo" aria-label="Buscar estilo" value={busca}
              onChange={ev => setBusca(ev.target.value)} data-fn="es_buscar" />
          </label>
        )}
      </div>

      <section id="estilos-painel" role="tabpanel" aria-labelledby={`aba-${aba}`}>
        {aba === "animacao" ? <Animacao ir={() => setAba("motion")} /> : (
          <>
            <div className="filtros">
              <LayoutGroup id="estilos-familias">
                <div className="chips" role="group" aria-label="Filtrar a Biblioteca de motion">
                  {[["", "Todas as famílias", base.length], ...fams].map(([k, t, n]) => (
                    <button key={k || "todas"} type="button" className={fam === k ? "chip chip-fam ativo" : "chip chip-fam"} aria-pressed={fam === k}
                      onClick={() => setFam(k)} data-fn="es_galeria">
                      {fam === k && <motion.span className="pilula" layoutId="estilos-familia-pilula" transition={pilula} />}
                      <span className="seg-texto">{t} <span className="conta">{fmt(n)}</span></span>
                    </button>
                  ))}
                  <span className="divisor" aria-hidden="true" />
                  <button type="button" className={soFav ? "chip ativo" : "chip"} aria-pressed={soFav} onClick={() => { setSoFav(v => !v); setFam(""); }} data-fn="es_favoritos">★ Favoritos</button>
                  {!estaFora("mimico") && (
                    <button type="button" className={soMim ? "chip ativo" : "chip"} aria-pressed={soMim} title="Os estilos que você aprovou no Mímico"
                      onClick={() => { setSoMim(v => !v); setFam(""); }} data-fn="es_mimico">
                      Do Mímico{estudos && <span className="conta">{fmt(nMim)}</span>}
                    </button>
                  )}
                  <button type="button" className={soInteira ? "chip ativo" : "chip"} aria-pressed={soInteira} title="Estilos com cenas de tela inteira, com fundo próprio"
                    onClick={() => { setSoInteira(v => !v); setFam(""); }} data-fn="es_uso_inteiro_overlay">Cena inteira</button>
                  <button type="button" className={soPorCima ? "chip ativo" : "chip"} aria-pressed={soPorCima} title="Estilos com peças desenhadas por cima da sua filmagem, com fundo transparente"
                    onClick={() => { setSoPorCima(v => !v); setFam(""); }} data-fn="es_uso_inteiro_overlay">Por cima da filmagem</button>
                  {!estaFora("shorts") && <a className="chip" href={hrefDe("/shorts")} title="Estilos pessoais são motores só desta instalação: ficam no Estúdio de Shorts, no cartão Estilos pessoais" data-fn="es_pessoais">Estilos pessoais</a>}
                </div>
              </LayoutGroup>
            </div>

            <div className="filtros-2">
              {/* versão só de vídeo longo: não há o que separar por formato */}
              {!estaFora("shorts") && <LayoutGroup id="estilos-formato">
                <div className="segmentos seg-pilula" role="group" aria-label="Formato">
                  {[["16:9", "Longos 16:9"], ["9:16", "Shorts 9:16"]].map(([k, t]) => (
                    <button key={k} type="button" className={formato === k ? "ativo" : ""} aria-pressed={formato === k} data-fn="es_filtro_formato"
                      title={formato === k ? "Clique de novo para ver os dois formatos" : undefined}
                      onClick={() => { setFormato(f => (f === k ? "" : k)); setFam(""); }}>
                      {formato === k && <motion.span className="pilula" layoutId="estilos-formato-pilula" transition={pilula} />}
                      <span className="seg-texto">{t}</span>
                    </button>
                  ))}
                </div>
              </LayoutGroup>}
              {!estaFora("shorts") && <span className="filtros-dica">Os vídeos longos e os Shorts têm filtros separados.</span>}
              <span className="repos">
                <span aria-live="polite" title={repos.detalhe || undefined}>{repos.texto}</span>
                <button type="button" className="bt bt-pequeno" onClick={conferir} disabled={repos.ocupado} data-fn="es_repositorios"
                  title="Confere na internet se os repositórios de onde os estilos vieram mudaram (só avisa, não baixa nada)">
                  <RefreshCw className="ico ico-p" />Conferir atualizações
                </button>
              </span>
            </div>

            <div className="estilos-corpo">
              <div className="pilha">
                {soMim && erroMimico && (
                  <div className="es-alerta" role="alert">
                    <p className="dica-erro">Não deu para ler os estilos do Mímico: {erroMimico}</p>
                    <button type="button" className="bt bt-pequeno" onClick={carregarMimico}>Tentar de novo</button>
                  </div>
                )}
                {soMim && !estudos && !erroMimico && <p className="texto-2">Carregando os estilos do Mímico…</p>}
                {lista ? (
                  <Galeria itens={vis} favs={favs} capas={capas} selId={atual ? atual.id : null} aoEscolher={escolher} aoFav={favoritar} frase={frase} />
                ) : erro ? (
                  <div className="vazio" role="alert">
                    <span className="vazio-ico"><TriangleAlert className="ico" /></span>
                    <h3>A lista de estilos: ainda não disponível</h3>
                    <p>{erro}</p>
                    <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
                  </div>
                ) : <p className="texto-2">Carregando…</p>}
              </div>
              {atual ? (
                <Ficha e={atual} capa={capas[atual.id] || {}} fav={favs.includes(atual.id)} aoFav={() => favoritar(atual.id)}
                  gerando={gerando} aoGerar={gerar} aviso={aviso} aoGuia={abrirGuia}
                  estudo={mim[atual.id]} alvoFixo={alvoFixo} aoAplicar={() => setAplicando(atual)} />
              ) : (
                <aside className="ficha" aria-label="Ficha do estilo"><p className="texto-2">Escolha um estilo para ver a ficha.</p></aside>
              )}
            </div>
          </>
        )}
      </section>

      {guia && <JanelaGuia guia={guia} fechar={fecharGuia} />}
      {aplicando && <Aplicar e={aplicando} fixo={alvoFixo} aoFechar={fecharAplicar} />}
    </div>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, Coins, Search, SlidersHorizontal, Upload } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U, useProjeto } from "../../projeto.js";
import { etapaOk, useNomesEstilo } from "../projeto/comum.js";
import { filtrar, importarVarios, lerPainel } from "./dados.js";
import ListaCenas from "./ListaCenas.jsx";
import CenaLado from "./CenaLado.jsx";
import Materiais from "./Materiais.jsx";
import Material from "./Material.jsx";
import Estimativa from "./Estimativa.jsx";
import Renderizar from "./Renderizar.jsx";
import "../../estilo/cenas.css";

const ABAS = [["cenas", "Cenas"], ["materiais", "Materiais"]];

// Cenas e materiais do vídeo longo: o que acompanha cada trecho da narração, a troca da mídia e a busca
export default function Cenas({ params, config }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const nomes = useNomesEstilo(true);
  const [painel, setPainel] = useState(null);
  const [erroP, setErroP] = useState("");
  const [aba, setAba] = useState("cenas");
  const [sel, setSel] = useState(null);
  const [filtro, setFiltro] = useState("todas");
  const [troca, setTroca] = useState(null);
  const [estimar, setEstimar] = useState(false);
  const [importando, setImportando] = useState(false);
  const arquivos = useRef(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const lerCenas = useCallback(async () => {
    try { const d = await lerPainel(id); if (vivo.current) { setPainel(d); setErroP(""); } }
    catch (e) { if (vivo.current) setErroP(e.message || String(e)); }
  }, [id]);
  useEffect(() => { setPainel(null); lerCenas(); }, [lerCenas]);
  const tudo = useCallback(async () => { await Promise.all([recarregar(), lerCenas()]); }, [recarregar, lerCenas]);

  const cenas = (painel && painel.cenas) || [];
  const atual = cenas.find(c => c.n === sel) || cenas[0] || null;
  const vis = filtrar(cenas, filtro);
  const iv = atual ? vis.findIndex(x => x.n === atual.n) : -1;
  const passo = d => { const nv = vis[iv + d]; if (nv) setSel(nv.n); };
  const cenaTroca = troca ? cenas.find(c => c.n === troca.n) : null;

  const importar = async lista => {
    if (arquivos.current) arquivos.current.value = "";
    if (!lista.length) return;
    setImportando(true);
    const r = await importarVarios(id, lista);
    setImportando(false);
    await tudo();
    if (r.erros.length || !r.ok) avisar(`${r.ok} de ${lista.length} arquivo(s) importado(s). ${r.erros.join(" · ")}`, "erro");
    else avisar(`${r.ok} arquivo(s) importado(s). Na Produção, Retomar refaz só as cenas trocadas.`);
  };
  const usado = async n => { setTroca(null); setAba("cenas"); setSel(n); await tudo(); };

  if (!p) {
    return erro ? (
      <div className="novo-col"><div className="cn-falha" role="alert">
        <p>Não deu para abrir o projeto: {erro}</p>
        <button type="button" className="bt" onClick={recarregar}>Tentar de novo</button>
      </div></div>
    ) : <p className="texto-p cn-carregando" role="status">Abrindo o projeto…</p>;
  }
  const bloqueado = p.estado === "rodando";
  const prod = hrefDe("/p/" + U(id) + "/producao");

  return (
    <Projeto p={p} id={id} etapa="producao" recarregar={recarregar}>
      <section className="cn-tela" aria-labelledby="cn-titulo">
        <header className="cn-topo">
          <div className="cn-topo-texto">
            <a className="bt bt-fantasma bt-pequeno cn-voltar" href={prod}><ArrowLeft className="ico ico-p" />Voltar à Produção</a>
            <h2 id="cn-titulo" className="cn-titulo">Cenas e materiais</h2>
            <p className="texto-p">Confira o que acompanha cada trecho da narração, troque a mídia que não gostou e ajuste a busca.</p>
          </div>
          <div className="fila">
            <Renderizar id={id} desligado={bloqueado || !etapaOk(p, "direcao")} aoFeito={tudo} pergunta="Buscar, conferir e renderizar na placa de vídeo só as cenas alteradas?"
              data-fn="pr_buscar_materiais" title="Busca, confere e renderiza na placa de vídeo só as cenas alteradas">
              <Search className="ico ico-p" />Buscar materiais
            </Renderizar>
            <button type="button" className="bt bt-pequeno" data-fn="pr_trocar_cena" disabled={importando}
              onClick={() => arquivos.current && arquivos.current.click()}>
              <Upload className="ico ico-p" />{importando ? "Importando…" : "Importar arquivos"}
            </button>
            <input ref={arquivos} type="file" accept="image/*,video/*" multiple hidden aria-label="Arquivos das cenas"
              onChange={ev => importar([...ev.target.files])} />
            <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="pr_buscar_materiais"
              onClick={() => { setTroca(null); setAba("materiais"); }}><SlidersHorizontal className="ico ico-p" />Configurar busca</button>
            <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="pr_estimar_creditos" disabled={!painel}
              onClick={() => setEstimar(true)}><Coins className="ico ico-p" />Estimar créditos e tokens</button>
          </div>
          <p className="texto-p cn-topo-nota">Importar: o número no nome do arquivo diz a cena (cena_03.png vai para a cena 3). Na Produção, Retomar refaz só as cenas trocadas.</p>
        </header>

        {!etapaOk(p, "direcao") && (
          <div className="proj-aviso" role="status">Conclua a Direção visual (planejar as cenas) antes de buscar materiais.</div>
        )}
        {bloqueado && <p className="texto-p" role="status">A produção está rodando: algumas trocas ficam paradas até ela terminar.</p>}

        {erroP && !painel ? (
          <div className="cn-falha" role="alert">
            <p>Não deu para ler as cenas: {erroP}</p>
            <button type="button" className="bt" onClick={lerCenas}>Tentar de novo</button>
          </div>
        ) : !painel ? (
          <p className="texto-p cn-carregando" role="status">Lendo as cenas…</p>
        ) : cenaTroca ? (
          <Material key={cenaTroca.n} id={id} c={cenaTroca} q0={troca.q} aoVoltar={() => setTroca(null)} aoUsado={usado} />
        ) : (
          <>
            <LayoutGroup id="cn-abas">
              <div className="abas aba-desliza" role="tablist" aria-label="Partes da tela">
                {ABAS.map(([k, n]) => (
                  <button key={k} type="button" role="tab" id={"cn-aba-" + k} aria-selected={aba === k} aria-controls={"cn-painel-" + k}
                    className={"aba" + (aba === k ? " ativo" : "")} onClick={() => setAba(k)}>
                    {n}
                    {aba === k && <motion.span layoutId="cn-aba-risco" className="aba-risco" aria-hidden="true"
                      transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                  </button>
                ))}
              </div>
            </LayoutGroup>
            {aba === "cenas" ? (
              <div className="cn-grade" role="tabpanel" id="cn-painel-cenas" aria-labelledby="cn-aba-cenas">
                <ListaCenas id={id} p={p} cenas={cenas} vis={vis} filtro={filtro} aoFiltro={setFiltro} sel={atual && atual.n} aoEscolher={setSel} />
                {atual ? (
                  <CenaLado key={atual.n} id={id} p={p} c={atual} pos={iv + 1} total={vis.length} aoAnterior={() => passo(-1)} aoProximo={() => passo(1)}
                    nomes={nomes} aoBuscar={q => setTroca({ n: atual.n, q })} recarregar={tudo} bloqueado={bloqueado} />
                ) : (
                  <aside className="cartao compacto cn-lado"><p className="texto-p">Sem cenas ainda. Planeje as cenas na Direção visual para ver o storyboard.</p></aside>
                )}
              </div>
            ) : (
              <div role="tabpanel" id="cn-painel-materiais" aria-labelledby="cn-aba-materiais">
                <Materiais id={id} p={p} cenas={cenas} config={config} aoBuscar={n => setTroca({ n, q: null })} aoTrocado={tudo} bloqueado={bloqueado} />
              </div>
            )}
          </>
        )}
      </section>
      <AnimatePresence>
        {estimar && <Estimativa key="estimar" p={p} cenas={cenas} config={config} aoFechar={() => setEstimar(false)} />}
      </AnimatePresence>
    </Projeto>
  );
}

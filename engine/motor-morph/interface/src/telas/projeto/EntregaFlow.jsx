// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Copy, Download, ImageIcon } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { CASCATA, ITEM } from "./comum.js";
import { arq, flowAcao, lerFlow, useCarga } from "./dadosEntrega.js";
import { Breve, Dobra, ErroCarga } from "./EntregaPecas.jsx";

// prompts dos planos que valem o Flow; as imagens voltam pela pasta Downloads, na ordem da lista
export default function EntregaFlow({ p, id }) {
  const avisar = useAvisar();
  const ler = useCallback(() => lerFlow(id), [id]);
  const fl = useCarga(ler);
  const { recarregar } = fl;
  const f = fl.dados;
  const itens = (f && f.itens) || [];
  const esperando = !!(f && f.lote && f.chegaram < itens.length);
  useEffect(() => {
    if (!esperando) return undefined;
    // lote esperando imagens: confere a pasta Downloads
    const t = setInterval(() => { if (!document.hidden) recarregar(); }, 5000);
    return () => clearInterval(t);
  }, [esperando, recarregar]);
  const [n, setN] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [tirar, setTirar] = useState(null);
  const [texto, setTexto] = useState(null);
  const porPrompt = n || String((f && f.por_prompt) || 1);
  const rodando = p.estado === "rodando";
  const com = itens.filter(i => i.arquivo);

  const fazer = async (chave, fn) => {
    setOcupado(chave);
    try { await fn(); } catch (e) { avisar(e.message || String(e), "erro"); } finally { setOcupado(""); }
  };
  const copiar = () => fazer("copiar", async () => {
    const r = await flowAcao(id, { acao: "copiar", por_prompt: +porPrompt });
    recarregar();
    const sobra = r.ficaram ? ` (ficaram ${r.ficaram} para a próxima vez)` : "";
    try { await navigator.clipboard.writeText(r.texto); avisar(`${r.n} prompts copiados${sobra}. Cole na extensão de lote do Flow.`); }
    catch (e) { setTexto({ titulo: `${r.n} prompts para o Flow${sobra}`, texto: r.texto }); } // o navegador pode negar a área de transferência
  });
  const aoTirar = k => fazer("tirar", async () => { await flowAcao(id, { acao: "tirar", k }); setTirar(null); recarregar(); });
  const aplicar = () => fazer("aplicar", async () => {
    const r = await flowAcao(id, { acao: "aplicar" }), erros = r.erros || [];
    avisar(`${r.cenas} cena(s) e ${r.miniaturas} miniatura(s) trocadas.${r.cenas ? " Na Produção, clique em Retomar para refazer só essas cenas." : ""}${erros.length ? " Não entraram: " + erros.join("; ") : ""}`, erros.length ? "erro" : "");
    recarregar();
  });

  const resumo = f ? (f.planos ? `${f.planos} imagens valem o Flow` : "Nada para mandar ao Flow") : fl.erro ? "Não deu para conferir" : "Conferindo…";
  return (
    <Dobra icone={ImageIcon} titulo="Imagens do Flow" resumo={resumo} data-fn="en_imagens_flow">
      {fl.erro && !f ? <ErroCarga texto={`Não deu para conferir as imagens do Flow: ${fl.erro}`} aoTentar={recarregar} />
        : !f ? <p className="texto-p" role="status">conferindo…</p>
        : !f.planos ? <p className="texto-p">Este vídeo ainda não tem imagem gerada nem miniatura para mandar ao Flow.</p>
        : (
          <>
            <p className="texto-p"><strong className="en-forte">{f.planos} imagens</strong> valem o Flow: as 3 imagens geradas que ficam mais tempo na tela em cada bloco e as miniaturas.</p>
            <div className="fila">
              <button type="button" className="bt bt-pequeno" onClick={copiar} disabled={ocupado === "copiar"} data-fn="pr_flow_prompts">
                <Copy className="ico ico-p" />{ocupado === "copiar" ? "Copiando…" : "Copiar prompts para o Flow"}
              </button>
              <label className="texto-p fila" htmlFor="en-flow-n">Imagens por prompt no Flow</label>
              <select id="en-flow-n" className="campo en-flow-n" value={porPrompt} onChange={ev => setN(ev.target.value)}>
                {[1, 2, 3, 4].map(v => <option key={v} value={String(v)}>{v}</option>)}
              </select>
            </div>
            <p className="texto-p">Cole na sua extensão de lote do Flow, um prompt por parágrafo. Intervalo sugerido: {f.intervalo_s} s ou mais entre prompts, no máximo {f.max_por_vez} por vez. O Flow já acusou atividade incomum numa conta depois de 63 imagens seguidas.</p>
            {f.lote && (
              <>
                <p className="texto-p" role="status" aria-live="polite">
                  Chegaram {f.chegaram} de {itens.length} pela pasta Downloads.{f.pedidos && f.chegaram < itens.length ? " Esperando as outras…" : ""}
                  {f.a_conferir ? ` ${f.a_conferir} ligada(s) só pela ordem (marca ⚠): confira antes de aplicar; um prompt que falhou no Flow empurra as seguintes uma casa.` : ""}
                </p>
                <motion.ul className="en-grade-flow" variants={CASCATA} initial="hidden" animate="show">
                  {com.map(i => (
                    <motion.li key={i.k} variants={ITEM} className={"en-flow-item" + (i.aplicado ? " en-aplicado" : "")}>
                      <figure>
                        <img className="en-flow-img" src={arq(id, i.arquivo)} alt={i.rotulo} loading="lazy" title={`${i.rotulo}${i.aplicado ? " (já no vídeo)" : ""}: ${i.fala}`} />
                        <figcaption title={i.rotulo}>{i.conferir ? "⚠ " : ""}{i.rotulo}{i.aplicado ? " · já no vídeo" : ""}</figcaption>
                      </figure>
                      {tirar === i.k ? (
                        <span className="en-duplo" onKeyDown={ev => { if (ev.key === "Escape") setTirar(null); }}>
                          <button type="button" className="bt bt-pequeno" autoFocus onClick={() => aoTirar(i.k)} disabled={ocupado === "tirar"}>Sim, tirar</button>
                          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setTirar(null)}>Não</button>
                        </span>
                      ) : (
                        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setTirar(i.k)}
                          title="Tirar esta imagem deste plano, se ela não é dele. As outras continuam onde estão.">Tirar</button>
                      )}
                    </motion.li>
                  ))}
                </motion.ul>
                <div className="fila">
                  <button type="button" className="bt bt-pequeno" onClick={aplicar} disabled={!f.a_aplicar || rodando || ocupado === "aplicar"}
                    title={rodando ? "Espere a etapa atual terminar" : undefined} data-fn="pr_flow_prompts">Aplicar no vídeo ({f.a_aplicar || 0})</button>
                  <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/p/" + U(id) + "/producao")} title="Na Produção, Retomar refaz só as cenas trocadas">Abrir a Produção</a>
                </div>
              </>
            )}
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Download className="ico ico-p" />Baixar todas <Breve /></button>
          </>
        )}
      <AnimatePresence>
        {texto && (
          <Janela key="prompts" titulo={texto.titulo} aoFechar={() => setTexto(null)}
            pe={<button type="button" className="bt" onClick={() => setTexto(null)}>Fechar</button>}>
            <p className="texto-2">O navegador não deixou copiar sozinho. Clique no texto, selecione tudo (Ctrl+A) e copie (Ctrl+C).</p>
            <textarea className="campo en-prompts" readOnly value={texto.texto} aria-label="Prompts para o Flow" />
          </Janela>
        )}
      </AnimatePresence>
    </Dobra>
  );
}

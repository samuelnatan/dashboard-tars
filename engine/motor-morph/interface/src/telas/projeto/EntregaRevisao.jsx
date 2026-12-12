// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Lightbulb, RefreshCw, Search, Wrench } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { CASCATA, ITEM } from "./comum.js";
import { abrirPasta, conferir, corrigirCena, lerRevisao, trechoDaCena, useCarga } from "./dadosEntrega.js";
import { Breve, Confirmar, ErroCarga } from "./EntregaPecas.jsx";

const ESTADO = { ok: ["selo selo-ok", "Certo"], atencao: ["selo selo-atraso", "Atenção"] };

export default function EntregaRevisao({ p, id, atualizar, aoMarcas, aoConta }) {
  const avisar = useAvisar();
  const ler = useCallback(() => lerRevisao(id), [id]);
  const rev = useCarga(ler);
  const d = rev.dados;
  const [filtro, setFiltro] = useState("");
  const rodando = p.estado === "rodando";
  const itens = (p.revisao || []).filter(r => r.item);
  const pend = ((p.revisao || []).find(r => r.pendencias) || {}).pendencias || [];
  const achados = (d && d.achados) || [];
  const rotulos = (d && d.rotulos) || {};
  const nomeCat = c => rotulos[c] || c || "Apontamento";
  const cats = [...new Set(achados.map(a => a.categoria))];
  const vis = filtro ? achados.filter(a => a.categoria === filtro) : achados;

  useEffect(() => {
    aoMarcas(achados.map(a => { const tr = trechoDaCena(p, a.cena); return tr && { t: tr.ini, titulo: `${tr.texto} · ${a.evidencia || nomeCat(a.categoria)}` }; }).filter(Boolean));
    aoConta(achados.length);
  }, [d, p.cenas]); // eslint-disable-line react-hooks/exhaustive-deps

  const fazer = async fn => { try { await fn(); } catch (e) { avisar(e.message || String(e), "erro"); } };
  const aoConferir = () => fazer(async () => { await conferir(id); avisar("Conferência começou; os apontamentos aparecem aqui quando terminar."); });
  const aoCorrigir = a => fazer(async () => { const r = await corrigirCena(id, a); avisar(r.feito || "Correção começou."); atualizar(); rev.recarregar(); });

  return (
    <>
      <div className="en-aba-cab">
        <p className="texto-p">Confere o vídeo com medidas e com a IA.</p>
        <div className="fila">
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={rev.recarregar} disabled={rev.carregando} data-fn="pr_revisao_auto">
            <RefreshCw className="ico ico-p" />{rev.carregando ? "Lendo os apontamentos…" : "Ler os apontamentos"}
          </button>
          <Confirmar data-fn="pr_conferir" classe="bt bt-pequeno" icone={<Search className="ico ico-p" />} rotulo="Conferir o vídeo agora"
            sim="Sim, conferir (placa de vídeo e IA)" desligado={!p.video || !!(p.entrada || {}).animado}
            titulo={(p.entrada || {}).animado ? "A conferência por cena não vale para o vídeo 100% animado" : p.video ? "Confere o vídeo com medidas e com a IA. Usa a placa de vídeo e a IA nos trechos em dúvida." : "Monte o vídeo primeiro"} aoSim={aoConferir} />
        </div>
      </div>

      <h3 className="en-sub">Conferências das etapas</h3>
      {itens.length > 0 ? (
        <motion.ul className="linhas" variants={CASCATA} initial="hidden" animate="show">
          {itens.map((r, i) => {
            const [cls, txt] = ESTADO[r.estado] || ["selo selo-breve", "A verificar"];
            return (
              <motion.li key={i} className="linha" variants={ITEM}>
                <div className="linha-texto">
                  <p className="linha-titulo" title={r.item}>{r.item}</p>
                  {r.detalhe && <p className="linha-meta" title={r.detalhe}>{r.detalhe}</p>}
                </div>
                <span className={cls}>{txt}</span>
              </motion.li>
            );
          })}
        </motion.ul>
      ) : <p className="texto-p">Aparece depois das etapas.</p>}
      {pend.length > 0 && (
        <p className="texto-p en-atencao">{pend.length} pendência(s) para conferir: {pend.slice(0, 3).map(a => a.mensagem).join(" · ")}</p>
      )}

      <h3 className="en-sub">Apontamentos da revisão</h3>
      {d && d.desatualizada && <p className="texto-p en-atencao">A revisão é de uma versão anterior do vídeo.</p>}
      {d && d.achados && d.ia === "desligada" && (
        <p className="texto-p" data-fn="en_revisao_no_fim">
          Conferida sozinha no fim do vídeo, só com as medidas (sem IA). Para a IA olhar os trechos em dúvida, use “Conferir o vídeo agora”.
        </p>
      )}
      {rev.erro && !d ? <ErroCarga texto={`Não deu para ler os apontamentos: ${rev.erro}`} aoTentar={rev.recarregar} />
        : !d ? <p className="texto-p" role="status">Carregando os apontamentos da revisão…</p>
        : !d.achados ? <p className="texto-p">{(p.entrada || {}).animado
          ? "O vídeo 100% animado é conferido enquanto é feito: a IA olha um quadro de cada plano, e o que ela não conseguiu confirmar aparece acima, nas pendências."
          : "A revisão automática ainda não rodou para este vídeo. Use “Conferir o vídeo agora”."}</p>
        : !achados.length ? <p className="texto-p">A revisão automática não apontou nada que dê para corrigir sozinho. Para trocar o material, use “Trocar uma cena” na Produção.</p>
        : (
          <div data-fn="pr_revisao_auto">
            {cats.length > 1 && (
              <div className="chips en-filtros" role="group" aria-label="Filtrar apontamentos">
                <button type="button" className={"chip" + (filtro ? "" : " ativo")} aria-pressed={!filtro} onClick={() => setFiltro("")}>
                  Todos <span className="en-conta-chip">{achados.length}</span>
                </button>
                {cats.map(c => (
                  <button key={c} type="button" className={"chip" + (filtro === c ? " ativo" : "")} aria-pressed={filtro === c} onClick={() => setFiltro(c)}>
                    {nomeCat(c)} <span className="en-conta-chip">{achados.filter(a => a.categoria === c).length}</span>
                  </button>
                ))}
              </div>
            )}
            <motion.ul className="en-achados" variants={CASCATA} initial="hidden" animate="show" key={filtro}>
              {vis.map((a, i) => {
                const tr = trechoDaCena(p, a.cena);
                return (
                  <motion.li key={`${a.cena}-${i}`} className="en-achado" variants={ITEM}>
                    <span className="en-grav" aria-hidden="true"><AlertTriangle className="ico" /></span>
                    <div className="en-achado-corpo">
                      <div className="en-achado-onde">
                        <span className="selo selo-atraso">{nomeCat(a.categoria)}</span>
                        <span className="reticencias texto-p">{tr ? `${tr.texto} · ` : ""}Cena {a.cena + 1}</span>
                      </div>
                      {a.evidencia && <p className="en-achado-erro">{a.evidencia}</p>}
                      {a.acao && <p className="en-achado-sug"><Lightbulb className="ico ico-p" /><span><strong>Sugestão:</strong> {a.acao}</span></p>}
                      <div className="fila en-achado-acoes">
                        {a.corrigir ? (
                          <Confirmar data-fn="pr_corrigir_bloco" classe="bt bt-pequeno en-bt-cena" icone={<Wrench className="ico ico-p" />} rotulo="Corrigir só esta cena"
                            sim={`Sim, corrigir a cena ${a.cena + 1} e montar de novo (placa de vídeo)`} desligado={rodando}
                            titulo={rodando ? "Espere a etapa atual terminar" : "Corrige só a cena apontada e monta de novo (o resto é reaproveitado). Usa a placa de vídeo."}
                            aoSim={() => aoCorrigir(a)} />
                        ) : <span className="texto-p">Sem correção automática: troque a cena na Produção.</span>}
                        <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">Ignorar <Breve /></button>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </motion.ul>
          </div>
        )}

      {p.video && (
        <p className="texto-p en-nota-aba" data-fn="en_relatorio_defeitos">
          Relatório de defeitos deste vídeo: revisao/relatorio_defeitos.md, na pasta do vídeo (sem chaves nem dados pessoais).
          Ele vai junto no diagnóstico de Ajustes, para mandar a quem conserta o MOTOR MORPH.{" "}
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => fazer(() => abrirPasta(id))}>Abrir a pasta</button>
        </p>
      )}

      {!(p.entrada || {}).animado && <p className="texto-p en-nota-aba">
        Corrigir um bloco: depois da montagem, corrige só a cena apontada pela revisão.{" "}
        <a href={hrefDe("/p/" + U(id) + "/producao")} data-fn="pr_refazer_trecho" title="Com blocos, refaz um bloco desde a etapa escolhida; também troca uma cena">
          Refazer um trecho na Produção
        </a>
      </p>}
    </>
  );
}

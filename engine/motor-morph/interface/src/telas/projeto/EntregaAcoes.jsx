// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Check, Download, FileDown, FolderOpen, Send, Smartphone, Trash2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { U, configurar } from "../../projeto.js";
import { seg } from "./comum.js";
import { abrirPasta, arq, caminhoVideo, exportar, fazerShorts, fecharProjeto, legendaLigada, limparRender, nomeVideo, opcoesDe, recodifica, st, tempoTotal } from "./dadosEntrega.js";
import { Breve, Confirmar, ErroCarga } from "./EntregaPecas.jsx";

const EXTRAS = [["srt", "Legenda .srt"], ["creditos", "Créditos"], ["wav", "Narração .wav"], ["miniaturas", "Miniaturas"]];
const SEM_VIDEO = "Monte o vídeo primeiro (Produção)";

export default function EntregaAcoes({ p, id, exp, atualizar, ir }) {
  const avisar = useAvisar();
  const e = p.entrada || {};
  const salvo = JSON.stringify(e.exportacao || {});
  const [x, setX] = useState(() => opcoesDe(e));
  useEffect(() => { setX(opcoesDe({ exportacao: JSON.parse(salvo) })); }, [salvo]);
  const [ocupado, setOcupado] = useState("");
  const [janela, setJanela] = useState(false);
  const temVideo = !!p.video, rodando = p.estado === "rodando", legOn = legendaLigada(e), animado = !!e.animado;
  const d = exp.dados || {}, t = d.tarefa, u = d.ultima, exportando = !!(t && t.estado === "rodando");
  const travado = !temVideo ? SEM_VIDEO : rodando ? "Produzindo agora" : "";
  // versão sem o Estúdio de Shorts: os atalhos para ele somem, como na tela atual (so-shorts)
  const semShorts = estaFora("shorts");
  const pasta = String((u && u.pasta) || "");
  const estadoExp = exportando ? `● ${t.mensagem || "exportando"}` : u ? `✓ ${u.quando || ""} · ${pasta.split(/[\\/]/).filter(Boolean).pop() || ""}` : "ainda não exportado";

  const fazer = async (chave, fn) => {
    setOcupado(chave);
    try { await fn(); } catch (er) { avisar(er.message || String(er), "erro"); } finally { setOcupado(""); }
  };
  const aoExportar = () => fazer("exportar", async () => { await exportar(id, x); await exp.recarregar(); avisar("Exportação começou."); });
  const aoPasta = () => fazer("pasta", async () => { const r = await abrirPasta(id); if (!r.ok) avisar("A pasta saida ainda não existe.", "erro"); });
  const aoShorts = () => fazer("shorts", async () => {
    const r = await fazerShorts(id);
    atualizar(); avisar("Projeto de cortes criado com este vídeo.");
    ir(`/p/${U(r.nome)}/cortes?e=momentos`);
  });
  const aoLegenda = () => fazer("legenda", async () => {
    await configurar(id, { legenda: legOn ? "nenhuma" : "palavra" });
    avisar(`Legendas ${legOn ? "desligadas" : "ligadas (palavra a palavra)"}. Vale a partir da próxima montagem.`);
    atualizar();
  });
  const aoLimpar = () => fazer("limpar", async () => { await limparRender(id); avisar("Render limpo. O vídeo final, a voz e a mídia ficaram."); atualizar(); });
  const aoFechar = () => fazer("fechar", async () => { await fecharProjeto(id); setJanela(false); avisar("Projeto fechado: só a exportação completa ficou."); atualizar(); });

  return (
    <section className="cartao compacto en-acoes" aria-label="Exportação">
      <div className="en-acoes-linha">
        {temVideo ? (
          <a className="bt bt-principal" href={`${arq(id, caminhoVideo(p))}?baixar=1`} download><Download className="ico" />Baixar .mp4</a>
        ) : <button type="button" className="bt bt-principal" disabled title={SEM_VIDEO}><Download className="ico" />Baixar .mp4</button>}
        <Confirmar data-fn="en_exportar" rotulo="Exportar" icone={<FileDown className="ico" />}
          sim={`Sim, exportar (${recodifica(x) ? "recodifica na placa de vídeo" : "cópia sem recodificar"})`}
          desligado={exportando || !temVideo} titulo={exportando ? "Exportando agora" : temVideo ? "Exporta o vídeo e o que estiver marcado em Também exportar" : SEM_VIDEO}
          aoSim={aoExportar} />
        <button type="button" className="bt" onClick={aoPasta} disabled={ocupado === "pasta"} data-fn="en_abrir_pasta"><FolderOpen className="ico" />Abrir a pasta</button>
        {!semShorts && (
          <button type="button" className="bt" onClick={aoShorts} disabled={!temVideo || ocupado === "shorts"} title={temVideo ? "Abre o Estúdio de Shorts com um projeto de cortes" : SEM_VIDEO}
            data-fn="en_shorts_deste"><Smartphone className="ico" />{ocupado === "shorts" ? "Criando o projeto…" : "Fazer Shorts deste vídeo"}</button>
        )}
      </div>

      <div className="en-tambem" role="group" aria-label="Também exportar" data-fn="en_exportar">
        <span className="rotulo">Também exportar</span>
        {EXTRAS.filter(([k]) => !(animado && (k === "srt" || k === "miniaturas"))).map(([k, n]) => {
          const off = k === "miniaturas" && e.miniatura === false, lig = !!x[k] && !off;
          return (
            <button key={k} type="button" className={"chip en-chip-opcao" + (lig ? " ativo" : "")} aria-pressed={lig} disabled={off}
              title={off ? "A miniatura está desligada neste projeto" : "Vale para a próxima exportação feita aqui"}
              onClick={() => setX(v => ({ ...v, [k]: !v[k] }))}><Check className="ico" />{n}</button>
          );
        })}
        <span className="chip em-breve" aria-disabled="true">Legenda .vtt <Breve /></span>
      </div>

      <p className="texto-p reticencias">{temVideo ? `${nomeVideo(p)} · ${seg(tempoTotal(p))} · ${e.formato || "16:9"} · feito na placa de vídeo` : "nenhum vídeo montado ainda"}</p>
      <p className="texto-p" role="status" aria-live="polite">
        Exportação: <span className={exportando ? "en-roxo" : u ? "en-verde" : ""} title={u && !exportando ? pasta : undefined}>{estadoExp}</span>
      </p>
      {exp.erro && !exp.dados && <ErroCarga texto={`Não deu para ler a exportação: ${exp.erro}`} aoTentar={exp.recarregar} />}

      {!animado && <div className="en-acoes-linha">
        <button type="button" className="en-chave-bt" aria-pressed={legOn} aria-label="Ligar ou desligar as legendas" onClick={aoLegenda}
          disabled={ocupado === "legenda"} data-fn="pr_legendas">
          <span className={"en-chave" + (legOn ? " ligada" : "")} aria-hidden="true" />Legendas
        </button>
        <span className="texto-p">{legOn ? (st(p, "legenda") === "ok" ? "gravadas no vídeo" : "ligadas") : "desligadas"} · vale a partir da próxima montagem</span>
      </div>}

      {!semShorts && (
        <p className="texto-p">
          Os cortes viram um projeto novo no Estúdio de Shorts, separado deste. O projeto de cortes já nasce com este vídeo pronto como fonte; os momentos só são procurados quando você mandar.{" "}
          <a href={hrefDe("/shorts?c=cortes")} data-fn="en_shorts_deste">Abrir o Estúdio de Shorts</a>
        </p>
      )}

      <div className="en-acoes-linha en-acoes-sep">
        <button type="button" className="bt em-breve" disabled aria-disabled="true" title="Postagem ainda não existe no MOTOR MORPH" data-fn="postagem">
          <Send className="ico" />Marcar como postado <Breve />
        </button>
        {!p.fechado && (
          <Confirmar data-fn="limpeza_automatica" rotulo="Limpar render" icone={<Trash2 className="ico" />} sim="Sim, limpar o render"
            desligado={!!travado} titulo={travado || "Apaga o render, a montagem e os vídeos dos blocos; o vídeo final, a voz e a mídia ficam"} aoSim={aoLimpar} />
        )}
        {p.fechado ? (
          <span className="selo selo-ok en-fechar" title="Só a exportação completa ficou neste projeto" data-fn="en_aprovado_fechar">
            <Check className="ico ico-p" />fechado em {p.fechado}
          </span>
        ) : (
          <button type="button" className="bt en-fechar" disabled={!!travado} title={travado || undefined} onClick={() => setJanela(true)} data-fn="en_aprovado_fechar">
            <Check className="ico" />Aprovado e fechar projeto
          </button>
        )}
      </div>
      <p className={"texto-p en-nota-fechar" + (p.fechado ? " en-fechado" : "")} data-fn="fechar_em_3_dias">
        {p.fechado ? "Só a exportação completa ficou neste projeto."
          : `Só a exportação completa fica no projeto. Sem o seu OK, ${estaFora("fechar_em_3_dias") ? "ele fica guardado até você apagar." : "ele fecha sozinho em 3 dias."}`}
      </p>

      <AnimatePresence>
        {janela && (
          <Janela key="fechar" titulo="Aprovado e fechar projeto?" aoFechar={() => setJanela(false)}
            pe={<>
              <button type="button" className="bt bt-fantasma" onClick={() => setJanela(false)}>Cancelar</button>
              <button type="button" className="bt bt-principal" onClick={aoFechar} disabled={ocupado === "fechar"}>
                <Check className="ico" />{ocupado === "fechar" ? "Fechando…" : "Aprovado e fechar projeto"}
              </button>
            </>}>
            <p className="texto-2">Fica só a exportação completa: o .mp4, a miniatura e os extras da exportação. O resto é apagado.{animado ? " As cenas animadas e a voz também: para mudar o vídeo depois, será preciso produzir de novo." : ""}</p>
          </Janela>
        )}
      </AnimatePresence>
    </section>
  );
}

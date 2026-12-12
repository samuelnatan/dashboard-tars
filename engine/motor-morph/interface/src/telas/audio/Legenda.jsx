// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Check, Download, Info, Link2, ListChecks, Maximize2, Pencil, Play, RefreshCw, Scissors, Upload } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U, configurar } from "../../projeto.js";
import { etapaOk, seg } from "../projeto/comum.js";
import Chave from "./Chave.jsx";
import EstiloLegenda from "./EstiloLegenda.jsx";
import { baixarSrt, lerSegmentos, lerSrt, previaLegenda, tLeg } from "./dados.js";

export default function Legenda({ refSecao, realce, p, id, leg, mudarLeg, salvarLegAgora, est, bloqueado, avisar, aoAbrirAba }) {
  const reduzir = useReducedMotionConfig();
  const [segs, setSegs] = useState(null);
  const [segErro, setSegErro] = useState("");
  const [editada, setEditada] = useState(false);
  const [importado, setImportado] = useState(false);
  const [sel, setSel] = useState(0);
  const [video, setVideo] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [restaurar, setRestaurar] = useState(false);
  const [aplicado, setAplicado] = useState("");
  const srt = useRef(null);
  const temVoz = !!p.voz;

  const lerSegs = useCallback(async () => {
    setSegErro("");
    try {
      const d = await lerSegmentos(id);
      setSegs((d.segmentos || []).map(s => ({ ...s }))); setEditada(!!d.editada); setImportado(false); setSel(0);
    } catch (e) { setSegErro(e.message || String(e)); }
  }, [id]);
  useEffect(() => { if (temVoz) lerSegs(); }, [temVoz, lerSegs]);

  const tentar = async (qual, fn) => {
    setOcupado(qual);
    try { await fn(); } catch (e) { avisar(e.message, "erro"); } finally { setOcupado(""); }
  };
  // clipe de 3 s desenhado na placa, com o mesmo motor do vídeo final
  const verPrevia = () => tentar("previa", async () => { const r = await previaLegenda(leg); setVideo(r.url); });
  const importarSrt = ev => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    tentar("srt", async () => {
      const novos = await lerSrt(await f.text());
      if (!novos || !novos.length) throw new Error("Nenhum segmento encontrado no SRT.");
      setSegs(novos); setSel(0); setImportado(true);
      avisar("SRT lido. Use Aplicar legenda para gravar no projeto.");
    });
  };
  const aplicar = () => tentar("aplicar", async () => {
    await salvarLegAgora(importado ? { legenda_edicao: segs } : undefined);
    if (importado) { setImportado(false); setEditada(true); }
    setAplicado(etapaOk(p, "tempos") ? "tempos" : "sem");
    avisar("Legenda salva no projeto.");
  });
  const voltarAuto = () => tentar("rest", async () => {
    await configurar(id, { legenda_edicao: null });
    setRestaurar(false);
    await lerSegs();
    avisar("A legenda voltou à automática desta versão do áudio.");
  });

  const al = leg.modo === "palavra" && est && est.alinhamento;
  const s = segs && segs[sel];

  return (
    <section ref={refSecao} id="au-legenda" role="tabpanel" aria-labelledby="au-aba-leg"
      className={"cartao au-legenda" + (realce ? " au-realce" : "") + (leg.mostrar ? "" : " au-leg-desligada")}>
      <div className="cartao-cab">
        <span className="rotulo">Legenda · prévia</span>
        <button type="button" className="au-link-p" onClick={aoAbrirAba}><Maximize2 className="ico ico-p" />Abrir a aba</button>
      </div>

      <div className="au-leg-liga" data-fn="pr_legendas">
        <span>Legendas no vídeo</span>
        <Chave ligada={leg.mostrar} aoMudar={v => mudarLeg({ mostrar: v })} rotulo="Ligar ou desligar as legendas" on="Ligadas" off="Desligadas" />
      </div>

      <div className="mini-169 tom-ambar au-leg-previa">
        {video ? <video src={video} autoPlay loop muted playsInline aria-label="Prévia da legenda desenhada na placa de vídeo" />
          : leg.mostrar && s ? <span className="au-leg-texto"><span>{s.texto}</span></span> : null}
        {s && !video && <span className="mini-duracao">{seg(s.ini)}</span>}
      </div>

      <div className="au-leg-ferr">
        <div className="fila">
          <button type="button" className="bt bt-pequeno" onClick={verPrevia} disabled={ocupado === "previa"} title="Clipe de 3 s com o estilo escolhido, desenhado na placa de vídeo">
            <Play className="ico ico-p" />{ocupado === "previa" ? "Desenhando na placa…" : "Ver a prévia (3 s, placa de vídeo)"}
          </button>
          {video && <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setVideo("")}>Voltar ao texto</button>}
        </div>
        <div className="fila">
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="pr_legendas_tela">
            <Pencil className="ico ico-p" />Editar texto e tempos<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="pr_legendas_tela">
            <ListChecks className="ico ico-p" />Revisar texto e tempos<span className="selo selo-breve">em breve</span>
          </button>
        </div>
        <EstiloLegenda leg={leg} mudarLeg={mudarLeg} />
      </div>

      {al && al.taxa_estimada > 0.3 && (
        <p className="au-pend">O destaque por palavra exige alinhamento por palavra: {al.estimadas} de {al.palavras} palavras têm tempo estimado. Revise os tempos ou desligue o realce.</p>
      )}

      {!temVoz ? (
        <div className="vazio au-vazio"><p>Gere a narração na etapa Voz: a legenda sai das palavras dela.</p>
          <a className="bt bt-pequeno" href={hrefDe("/p/" + U(id) + "/voz")}>Ir para a Voz</a></div>
      ) : segErro && !segs ? (
        <div className="au-pend" role="alert">
          <p>Não deu para ler a legenda: {segErro}</p>
          <button type="button" className="bt bt-pequeno" onClick={lerSegs}><RefreshCw className="ico ico-p" />Tentar de novo</button>
        </div>
      ) : !segs ? (
        <p className="texto-p" role="status">Carregando a legenda…</p>
      ) : !segs.length ? (
        <div className="vazio au-vazio"><p>A legenda ainda não tem blocos. Ela aparece depois dos tempos da narração; você também pode importar um SRT.</p></div>
      ) : (
        <ol className="au-blocos" aria-label="Blocos da legenda">
          {segs.map((x, i) => (
            <motion.li key={i} className={"au-bloco" + (i === sel ? " ativo" : "")} tabIndex={0} aria-current={i === sel ? "true" : undefined}
              initial={reduzir ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: Math.min(i, 12) * 0.04 }}
              onClick={() => setSel(i)}
              onKeyDown={ev => { if (ev.target === ev.currentTarget && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); setSel(i); } }}>
              <span className="au-bloco-num">{i + 1}</span>
              <div className="au-bloco-corpo">
                <div className="au-bloco-cab"><span className="au-bloco-tempo">{tLeg(x.ini)} → {tLeg(x.fim)}</span><span className="au-bloco-meta">{String(x.texto || "").length} car.</span></div>
                <p className="au-bloco-texto">{x.texto}</p>
                {i === sel && (
                  <div className="au-bloco-acoes">
                    <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="pr_legendas_tela">
                      <Scissors className="ico ico-p" />Dividir aqui<span className="selo selo-breve">em breve</span>
                    </button>
                    <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="pr_legendas_tela">
                      <Link2 className="ico ico-p" />Unir ao próximo<span className="selo selo-breve">em breve</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.li>
          ))}
        </ol>
      )}

      <p className="au-leg-nota">A legenda sai das palavras da narração. Se você cortar falas na linha do tempo, ela é recalculada das palavras que sobraram.</p>

      <div className="fila au-leg-arq">
        <button type="button" className="bt bt-pequeno" onClick={() => srt.current && srt.current.click()} disabled={ocupado === "srt"}>
          <Upload className="ico ico-p" />{ocupado === "srt" ? "Lendo…" : "Importar SRT"}
        </button>
        <input ref={srt} type="file" accept=".srt" hidden onChange={importarSrt} aria-label="Arquivo SRT" />
        <button type="button" className="bt bt-pequeno" onClick={() => baixarSrt(segs, (p.entrada || {}).titulo)} disabled={!segs || !segs.length}>
          <Download className="ico ico-p" />Exportar SRT
        </button>
        <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="O arquivo .vtt ainda não existe no MOTOR MORPH" data-fn="pr_legendas_tela">
          <Download className="ico ico-p" />.vtt<span className="selo selo-breve">em breve</span>
        </button>
        {editada && (restaurar ? (
          <>
            <button type="button" className="bt bt-pequeno" onClick={voltarAuto} disabled={ocupado === "rest"}>{ocupado === "rest" ? "Voltando…" : "Sim, descartar as edições"}</button>
            <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setRestaurar(false)}>Não</button>
          </>
        ) : (
          <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setRestaurar(true)} title="Volta às legendas automáticas desta versão do áudio">
            <RefreshCw className="ico ico-p" />Voltar à automática
          </button>
        ))}
      </div>

      <div className="au-leg-pe">
        <span className="texto-p">
          {segs ? `${segs.length} bloco${segs.length === 1 ? "" : "s"}` : "Blocos: ainda não disponível"}
          {editada && !importado ? " · editada" : ""}{importado ? " · SRT importado, ainda não aplicado" : ""}
        </span>
        <button type="button" className="bt" onClick={aplicar} disabled={bloqueado || ocupado === "aplicar"} title={bloqueado ? "Espere a produção terminar" : undefined}>
          <Check className="ico ico-p" />{ocupado === "aplicar" ? "Salvando…" : "Aplicar legenda"}
        </button>
      </div>
      {aplicado && (
        <p className="texto-p au-nota" role="status">
          {aplicado === "tempos" ? <>Salvo. Para a legenda nova entrar no vídeo, refaça a legenda e a montagem na <a href={hrefDe("/p/" + U(id) + "/producao")}>Produção</a>.</>
            : <><Info className="ico ico-p au-ico-linha" />Salvo. Vale quando a narração estiver pronta.</>}
        </p>
      )}
    </section>
  );
}

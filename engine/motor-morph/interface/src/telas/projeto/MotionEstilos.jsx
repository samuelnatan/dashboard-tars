// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { FileText, Library, RefreshCw, Sparkles } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { CASCATA, ITEM, refsCheias } from "./comum.js";
import { MIMICO_PARTES, memoria, proximoMimico, sugerirEstilos } from "./dadosPlano.js";
import { Chip } from "./Escolha.jsx";

// recomendação dos 3 estilos (placa de vídeo, sem IA), escolha do estilo e o que copiar do canal estudado
export default function MotionEstilos({ p, id, base, ocupado, rodar, gravar, avisar }) {
  const reduzir = useReducedMotionConfig();
  const [sug, setSug] = useState(() => memoria.sug[id] || null);
  const e = p.entrada || {}, sel = (e.motion || {}).estilo || "", temRef = refsCheias(e).length > 0, partes = e.mimico_partes;
  const lista = (e.motion || {}).estilos?.length ? e.motion.estilos : sel ? [sel] : [];  // o 1º é o principal; os outros revezam por bloco
  const nome = i => (base.estilos.find(x => x.id === i) || {}).nome || i;
  const ok = Array.isArray(sug);
  const sugerir = (nomeBt, forcar, referencia) => rodar(nomeBt, async () => {
    let r;
    try { r = await sugerirEstilos(id, forcar, referencia); }
    catch (er) { r = { erro: er.message || String(er) }; avisar(r.erro, "erro"); }
    memoria.sug[id] = r;
    setSug(r);
  });
  const juntar = novo => gravar("estilo", en => ({ motion: { ...(en.motion || {}), estilo: novo[0] || null, estilos: novo } }));
  // trocar o principal mantém os que revezam; antes a escolha zerava a lista e só a tela de Montagem somava, e só entre 10 sugeridos
  const escolher = v => juntar([v, ...lista.filter(x => x !== v && x !== sel)]);
  const somar = v => juntar([...lista, v]);
  const tirar = v => juntar(lista.filter(x => x !== v));
  const mimico = v => gravar("mimico", en => ({ mimico_partes: proximoMimico(en.mimico_partes, v) }));
  const rotuloSug = (nomeBt, txt) => (ocupado === nomeBt ? "Comparando na placa de vídeo…" : txt);
  const marcada = k => partes === "tudo" || (Array.isArray(partes) && partes.includes(k));

  return (
    <section className="cartao" aria-labelledby="pp-motion-tit">
      <div className="cartao-cab">
        <div>
          <span className="rotulo">4 · Motion · a Motor MORPH recomenda</span>
          <h2 id="pp-motion-tit" className="titulo-secao">{sel ? nome(sel) + (lista.length > 1 ? ` + ${lista.length - 1}` : "") : "Pelo seu pedido"}</h2>
        </div>
      </div>

      {sug && sug.erro && <p className="pp-nota pp-nota-erro" role="alert">{sug.erro}</p>}
      {ok ? (
        <motion.div className="pp-recs" variants={CASCATA} initial="hidden" animate="show" data-fn="nv_recomendar_estilos">
          {sug.map((x, k) => (
            <motion.button key={x.id} type="button" variants={ITEM} whileHover={reduzir ? undefined : { y: -3 }}
              className={"pp-rec" + (x.id === sel ? " ativo" : "")} aria-pressed={x.id === sel} title={x.tecnica || undefined}
              onClick={() => { if (x.id !== sel) escolher(x.id); }} disabled={!!ocupado}>
              <span className="pp-rec-img"><img src={"/api/direcao/folha/" + U(x.id)} alt="" loading="lazy" /></span>
              <span className="pp-rec-nome"><span className="reticencias">{x.nome}</span><span className="selo">{k + 1}º</span></span>
              <span className="pp-rec-porque">{x.porque}</span>
            </motion.button>
          ))}
        </motion.div>
      ) : (
        <div className="fila pp-acoes">
          <button type="button" className="bt bt-principal" onClick={() => sugerir("sug", false, false)} disabled={!!ocupado} data-fn="nv_recomendar_estilos">
            <Sparkles className="ico ico-p" />{rotuloSug("sug", "Recomendar 3 estilos")}
          </button>
          <span className="texto-p">compara o tema com as folhas dos estilos na placa de vídeo, sem gastar IA</span>
        </div>
      )}

      <div className="pp-linhas">
        <div className="pp-linha">
          <label htmlFor="pp-estilo" className="pp-linha-nome">Estilo</label>
          <div className="pp-linha-valor">
            <select id="pp-estilo" className="campo" value={sel} disabled={ocupado === "estilo"} data-fn="nv_escolher_estilo"
              onChange={ev => { if (ev.target.value) escolher(ev.target.value); }}>
              <option value="">escolha um estilo…</option>
              {sel && !base.estilos.some(x => x.id === sel) && <option value={sel}>{sel}</option>}
              {base.estilos.map(x => <option key={x.id} value={x.id}>{(x.nome || x.id) + (x.pacote ? " · usa o navegador" : "")}</option>)}
            </select>
            {p.usa_navegador && <small className="pp-dica">usa o navegador: a Motor MORPH avisa antes de produzir</small>}
          </div>
        </div>

        {sel && !sel.startsWith("mimico.") && (
          <div className="pp-linha">
            <span className="pp-linha-nome">Revezar com</span>
            <div className="pp-linha-valor">
              <div className="pp-chips" data-fn="nv_revezar_estilos">
                {lista.slice(1).map(x => (
                  <Chip key={x} ligado title="tirar este estilo do revezamento" onClick={() => tirar(x)} disabled={ocupado === "estilo"}>{nome(x)} ×</Chip>
                ))}
                {lista.length < 10 && (
                  <select className="campo" value="" aria-label="Somar outro estilo" disabled={ocupado === "estilo"}
                    onChange={ev => { if (ev.target.value) somar(ev.target.value); }}>
                    <option value="">somar outro estilo…</option>
                    {base.estilos.filter(x => !lista.includes(x.id) && !x.id.startsWith("mimico.")).map(x => <option key={x.id} value={x.id}>{x.nome || x.id}</option>)}
                  </select>
                )}
              </div>
              <small className="pp-dica">{lista.length > 1 ? `${lista.length} estilos: revezam por bloco do vídeo, na troca de parágrafo (blocos de pelo menos 45 s; num vídeo curto, menores, para todos entrarem)`
                : "um estilo só no vídeo inteiro; some outros para revezar por bloco"}</small>
            </div>
          </div>
        )}

        {sel.startsWith("mimico.") && (
          <div className="pp-linha">
            <span className="pp-linha-nome">Copiar do canal</span>
            <div className="pp-linha-valor">
              <div className="pp-chips" data-fn="nv_mimico_1a1">
                <Chip ligado={partes === "tudo"} title="copia as quatro partes do canal estudado" onClick={() => mimico("tudo")} disabled={ocupado === "mimico"}>1:1 tudo</Chip>
                {MIMICO_PARTES.map(([k, n, d]) => (
                  <Chip key={k} ligado={marcada(k)} title={d} onClick={() => mimico(k)} disabled={ocupado === "mimico"}>{n}</Chip>
                ))}
              </div>
              <small className="pp-dica">só o que estiver marcado segue o canal; o resto fica no padrão do MOTOR MORPH</small>
            </div>
          </div>
        )}
      </div>

      <div className="fila pp-acoes">
        <a className="bt" href={hrefDe("/bibliotecas/motion")}><Library className="ico ico-p" />Ver a biblioteca inteira</a>
        {ok && (
          <button type="button" className="bt" onClick={() => sugerir("sug-forcar", true, false)} disabled={!!ocupado} data-fn="nv_recomendar_estilos">
            <RefreshCw className="ico ico-p" />{rotuloSug("sug-forcar", "Sugerir de novo")}
          </button>
        )}
        <button type="button" className="bt" onClick={() => sugerir("sug-ref", false, true)} disabled={!temRef || !!ocupado} data-fn="nv_estilo_pela_referencia"
          title={temRef ? "compara o começo das referências anexadas com as folhas dos estilos, na placa de vídeo, sem gastar IA" : "Anexe uma referência na etapa 2 primeiro"}>
          <FileText className="ico ico-p" />{rotuloSug("sug-ref", "Recomendar pela referência")}
        </button>
        {!temRef && <a className="texto-p" href={hrefDe("/p/" + U(id) + "/referencia")}>Anexe uma referência na etapa 2 primeiro</a>}
      </div>
    </section>
  );
}

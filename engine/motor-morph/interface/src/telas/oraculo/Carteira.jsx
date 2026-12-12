// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowRight, Pencil, Search } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Pilulas from "./Pilulas.jsx";
import { U } from "./dados.js";
import { entrada } from "./comum.js";
import { CHANNEL_STAGES, channelStage, dateKey, matchingChannels } from "./nucleo.js";
import { contar, conteudosDe, corDe, dataCurta, iniciais, seloEtapa } from "./acoes.js";

const ETAPAS = [["", "Todos"], ...Object.entries(CHANNEL_STAGES)];

// carteira de canais: buscar por nome ou plataforma, filtrar por status, abrir a ficha e editar
export default function Carteira({ oraculo, aoEditar }) {
  const reduzir = useReducedMotionConfig();
  const [busca, setBusca] = useState("");
  const [etapa, setEtapa] = useState("");
  const campo = useRef(null);
  useEffect(() => {
    // Ctrl+K leva à busca, como no Oráculo antigo; com uma janela aberta o atalho não rouba o foco dela
    const tecla = ev => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k" && !document.querySelector(".cx-janela")) {
        ev.preventDefault();
        if (campo.current) campo.current.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  const achados = matchingChannels(oraculo.canais, busca, etapa);
  const hoje = dateKey(new Date());
  return (
    <motion.section className="cartao" aria-label="Carteira de canais" data-fn="oraculo_carteira" {...entrada(reduzir, 0, true)}>
      <div className="cartao-cab">
        <div>
          <h2 className="titulo-secao">Carteira de canais</h2>
          <p className="texto-p">{contar(oraculo.canais.length, "canal", "canais")} · a estratégia, as referências e os conteúdos de cada um</p>
        </div>
      </div>

      <div className="oc-carteira-barra">
        <label className="oc-busca">
          <Search className="ico ico-p" aria-hidden="true" />
          <input ref={campo} type="search" className="campo" value={busca} onChange={ev => setBusca(ev.target.value)}
            placeholder="Nome ou plataforma" aria-label="Buscar canais por nome ou plataforma" aria-keyshortcuts="Control+K Meta+K" />
          <kbd aria-hidden="true">Ctrl K</kbd>
        </label>
        <Pilulas opcoes={ETAPAS} valor={etapa} aoMudar={setEtapa} rotulo="Filtrar canais por status" />
      </div>

      {achados.length ? (
        <div className="oc-canais">
          {achados.map((c, i) => {
            const posts = c.posts || [];
            const proximos = conteudosDe([c]).filter(x => x.post.date >= hoje && x.post.status !== "published").slice(0, 2);
            const diretrizes = String((c.briefing && c.briefing.guidelines) || "").trim();
            const est = channelStage(c);
            return (
              <motion.article key={c.id} className="cartao compacto oc-canal" {...entrada(reduzir, Math.min(i, 8), true)}>
                <header className="oc-canal-cab">
                  <span className={"oc-mono oc-cor-" + corDe(c)} aria-hidden="true">{iniciais(c.name)}</span>
                  <div className="oc-canal-nome">
                    <h3 className="reticencias" title={c.name}>{c.name}</h3>
                    <p className="texto-p">{c.platform} · {contar(posts.length, "conteúdo", "conteúdos")} · {contar((c.notes || []).length, "nota", "notas")}</p>
                  </div>
                  <span className={seloEtapa[est]}>{CHANNEL_STAGES[est]}</span>
                </header>
                <div className="oc-canal-parte">
                  <span className="rotulo">Próximos conteúdos</span>
                  {proximos.length ? (
                    <ul>
                      {proximos.map(x => (
                        <li key={x.post.id}><span title={x.post.title}>{x.post.title}</span><time dateTime={x.post.date}>{dataCurta(x.post.date)}</time></li>
                      ))}
                    </ul>
                  ) : <p className="texto-p">Nenhum conteúdo com data prevista.</p>}
                </div>
                <div className="oc-canal-parte">
                  <span className="rotulo">Diretrizes do canal</span>
                  <p className="texto-p oc-duas-linhas">{diretrizes || "Adicione as diretrizes no briefing."}</p>
                </div>
                <footer className="oc-canal-pe">
                  <a className="bt bt-pequeno" href={hrefDe("/oraculo/ficha?canal=" + U(c.id))}>
                    Abrir a ficha<ArrowRight className="ico ico-p" aria-hidden="true" />
                  </a>
                  <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" data-fn="oraculo_canal" onClick={() => aoEditar(c)}
                    aria-label={"Editar o canal " + c.name} title={"Editar o canal " + c.name}>
                    <Pencil className="ico ico-p" />
                  </button>
                </footer>
              </motion.article>
            );
          })}
        </div>
      ) : (
        <div className="vazio or-vazio">
          <span className="vazio-ico" aria-hidden="true"><Search className="ico" /></span>
          <h3>Nenhum canal encontrado</h3>
          <p>Altere a busca ou o filtro de status.</p>
        </div>
      )}
    </motion.section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion, useReducedMotionConfig } from "motion/react";
import { Database, Download, ExternalLink, Info, RefreshCw } from "lucide-react";

const SITUACAO = { em_dia: ["selo selo-ok", "em dia"], novidade: ["selo", "tem novidade"], sem_resposta: ["selo selo-breve", "sem resposta"] };
const seguro = u => typeof u === "string" && /^https?:\/\//i.test(u);

export default function Repos({ r, erro, conferindo, hora, aoConferir }) {
  const reduzir = useReducedMotionConfig();
  const repos = (r && r.repos) || [];
  const nota = !r ? "" : repos.length
    ? (r.novidades ? `${r.novidades} com novidade na internet. Atualizar é escolha sua: os estilos do MOTOR MORPH foram feitos em cima da versão que está aqui.` : "Tudo em dia com a internet.")
    : "Nenhum repositório clonado nesta instalação.";
  return (
    <section className="cartao mt-repos" aria-label="Repositórios dos estilos">
      <div className="cartao-cab">
        <h2 className="titulo-secao">Repositórios dos estilos</h2>
        <span className="texto-p reticencias" role="status" aria-live="polite">
          {conferindo ? "Conferindo na internet…" : r ? `Conferido hoje, ${hora}` : "Ainda não conferido"}
        </span>
      </div>
      <p className="mt-repo-nota"><Info className="ico ico-p" /><span>Aqui ficam as folhas de cada estilo: paletas, guias e demonstrações. Os motores, que desenham a animação, ficam na aba Motores.</span></p>

      {erro && (
        <div className="bb-erro" role="alert"><span>Não deu para conferir: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={aoConferir} disabled={conferindo}>Tentar de novo</button></div>
      )}

      {!r && !erro && (
        <div className="vazio">
          <span className="vazio-ico"><RefreshCw className="ico" /></span>
          <h3>Confira se os repositórios mudaram</h3>
          <p>Confere na internet se os repositórios de onde os estilos vieram mudaram. Só avisa, não baixa nada.</p>
          <button type="button" className="bt bt-pequeno" onClick={aoConferir} disabled={conferindo} data-fn="es_repositorios">
            {conferindo ? "Conferindo na internet…" : "Conferir atualizações"}
          </button>
        </div>
      )}

      {r && (
        <>
          <p className="texto-2 mt-repo-resumo">{nota}</p>
          <ul className="linhas">
            {repos.map((x, i) => {
              const s = SITUACAO[x.situacao] || ["selo selo-breve", x.situacao || "?"];
              return (
                <motion.li key={(x.nome || "") + i} className="linha mt-repo" initial={reduzir ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: reduzir ? 0 : Math.min(i, 15) * 0.04 }}>
                  <span className="mt-repo-ico"><Database className="ico" /></span>
                  <div className="linha-texto">
                    <p className="linha-titulo">{x.nome}</p>
                    <p className="linha-meta">aqui: {x.data_local || "?"}</p>
                  </div>
                  <div className="linha-fim">
                    <span className={s[0]}>{s[1]}</span>
                    {x.situacao === "novidade" && (
                      <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Download className="ico ico-p" />Atualizar<span className="selo selo-breve">em breve</span></button>
                    )}
                    {seguro(x.url) && (
                      <a className="bt bt-fantasma bt-pequeno" href={x.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${x.nome} na internet`}>
                        <ExternalLink className="ico ico-p" />abrir
                      </a>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

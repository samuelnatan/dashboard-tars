// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Info, Layers, Palette, RotateCcw, Sparkles } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useFora } from "../../dados.js";
import { U, configurar, useProjeto } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { CASCATA, refsCheias, refsDe } from "./comum.js";
import { gravarRef, lerJeito, useAcao } from "./dadosPlano.js";
import PlanoCarga from "./PlanoCarga.jsx";
import RefVaga from "./RefVaga.jsx";
import RefJanela from "./RefJanela.jsx";
import RefJeito from "./RefJeito.jsx";
import "../../estilo/projeto-plano.css";

export default function Referencia({ params, ir }) {
  const id = params.id;
  const proj = useProjeto(id);
  return (
    <PlanoCarga id={id} etapa="referencia" proj={proj}>
      {p => <Miolo p={p} id={id} ir={ir} recarregar={proj.recarregar} />}
    </PlanoCarga>
  );
}

function Miolo({ p, id, ir, recarregar }) {
  const semMimico = useFora().includes("mimico");
  const avisar = useAvisar();
  const [ocupado, rodar] = useAcao(avisar);
  const [janela, setJanela] = useState(null);
  const [jeito, setJeito] = useState(null);
  const e = p.entrada || {}, refs = refsDe(e), n = refsCheias(e).length, sem = !!e.sem_referencias;
  const podeLer = n > 0 && !sem;
  // relê antes de gravar para não apagar o que outra aba gravou
  const fresca = async () => (((await recarregar()) || p).entrada || {});
  const gravar = (i, texto) => rodar("ref" + i, async () => {
    await gravarRef(id, await fresca(), i, texto);
    await recarregar();
    avisar(texto ? "Referência salva no projeto." : "Referência tirada.");
    return true;
  });
  const ler = () => rodar("ler", async () => setJeito(await lerJeito(await fresca())));
  const semRef = sim => rodar("sem", async () => {
    await configurar(id, { sem_referencias: sim });
    if (sim) ir("/p/" + U(id) + "/tamanho");
    else { await recarregar(); avisar("As referências voltaram a valer neste roteiro."); }
  });

  return (
    <div className="pp-tela">
      <div className="pp-cab-tela">
        <div>
          <span className="rotulo">2 · Roteiros de referência</span>
          <h2 className="titulo-secao">Referências</h2>
          <p className="subtitulo">Traga até 3 roteiros que você gosta. A Motor MORPH usa o jeito deles, nunca o texto.</p>
        </div>
        <span className="texto-p fila"><Info className="ico ico-p" />Opcional · dá para seguir sem</span>
      </div>

      <div className="pp-refs-grade">
        <section className="cartao" aria-label="Roteiros de referência">
          <div className="cartao-cab">
            <h3 className="titulo-secao">Roteiros de referência · até 3</h3>
            <span className="fila">
              {sem && n > 0 && <span className="selo selo-breve">desligadas neste roteiro</span>}
              <span className="selo">{n} de 3 vagas</span>
            </span>
          </div>

          <motion.div className="pp-vagas" data-fn="nv_referencias" variants={CASCATA} initial="hidden" animate="show">
            {refs.map((r, i) => (
              <RefVaga key={i} i={i} texto={r} p={p} ocupado={ocupado}
                aoAbrir={(texto, foco) => setJanela({ i, texto: texto ?? r, foco })} aoTirar={() => gravar(i, "")} />
            ))}
          </motion.div>

          <div className="pp-leitura">
            <div className="pp-leitura-cab">
              <h4 className="pp-sub-tit">Quanto a IA lê de cada referência</h4>
              <div className="fila">
                <div className="segmentos pp-seg em-breve" role="group" aria-label="Quanto a IA lê" aria-disabled="true">
                  <button type="button" disabled>Começo</button>
                  <button type="button" disabled>Metade</button>
                  <button type="button" disabled>Tudo</button>
                </div>
                <span className="selo selo-breve">em breve</span>
              </div>
            </div>
            <p className="pp-aviso"><Info className="ico ico-p" />
              <span>A IA estuda as referências para entender o tom, a estrutura e o público, e depois o roteiro sai no mesmo jeito. Escolher quanto ela lê de cada uma ainda não existe.</span>
            </p>
            <div className="pp-acoes-ler">
              <button type="button" className="bt pp-bt-ia" onClick={ler} disabled={!podeLer || !!ocupado} data-fn="nv_ler_jeito"
                title={podeLer ? undefined : sem ? "As referências estão desligadas neste roteiro" : "Anexe uma referência primeiro"}>
                <Sparkles className="ico" />{ocupado === "ler" ? "Lendo…" : "Ler o jeito delas (usa IA)"}
              </button>
              <span className="texto-p" role="status">
                {podeLer ? `${n} referência${n > 1 ? "s" : ""} · usa IA · nada muda até você aplicar`
                  : sem ? "As referências estão desligadas neste roteiro." : "Anexe uma referência primeiro."}
              </span>
            </div>
          </div>

          <nav className="pp-alternativas" aria-label="Outros caminhos">
            {sem ? (
              <button type="button" className="bt bt-pequeno" onClick={() => semRef(false)} disabled={!!ocupado} data-fn="nv_sem_referencias">
                <RotateCcw className="ico ico-p" />Reativar as referências
              </button>
            ) : (
              <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => semRef(true)} disabled={!!ocupado} data-fn="nv_sem_referencias">
                Seguir sem referências<ArrowRight className="ico ico-p" />
              </button>
            )}
            <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true">
              <Sparkles className="ico ico-p" />Sugerir tom com IA sem referência<span className="selo selo-breve">em breve</span>
            </button>
            {/* na versão sem o Mímico o botão some: lá "em breve" seria promessa que não se cumpre */}
            {!semMimico && (
              <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true">
                <Layers className="ico ico-p" />Usar um estudo do Mímico<span className="selo selo-breve">em breve</span>
              </button>
            )}
          </nav>
          <p className="texto-p pp-nota-pe">Ela usa o jeito das referências, nunca o texto delas. Sem referências, o roteiro sai só do briefing e das escolhas do plano; os anexos ficam guardados.</p>
        </section>

        <RefJeito p={p} id={id} jeito={jeito} aoDescartar={() => setJeito(null)} rodar={rodar} ocupado={ocupado} recarregar={recarregar} avisar={avisar} />
      </div>

      <footer className="pp-rodape">
        {!e.animado && <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(id) + "/motion")}>
          <Palette className="ico ico-p" />Recomendar o estilo pela referência (na etapa Motion)
        </a>}
        <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/tamanho")}>Seguir para o Tamanho<ArrowRight className="ico ico-p" /></a>
      </footer>

      <AnimatePresence>
        {janela && (
          <RefJanela key="ref" i={janela.i} inicial={janela.texto} foco={janela.foco} ocupado={ocupado}
            aoSalvar={t => gravar(janela.i, t)} aoFechar={() => setJanela(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

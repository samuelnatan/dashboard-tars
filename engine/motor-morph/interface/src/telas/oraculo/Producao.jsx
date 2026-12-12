// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Info, Plus, Sparkles } from "lucide-react";
import Carteira from "./Carteira.jsx";
import Conteudos from "./Conteudos.jsx";
import EditorCanal from "./EditorCanal.jsx";
import EditorConteudo from "./EditorConteudo.jsx";
import Faixa from "./Faixa.jsx";
import ImportarCanais from "./ImportarCanais.jsx";
import OraculoTopo from "./OraculoTopo.jsx";
import Secretaria from "./Secretaria.jsx";
import Trazer from "./Trazer.jsx";
import { useOraculo } from "./dados.js";
import { entrada, useFaixa } from "./comum.js";
import "../../estilo/oraculo.css";
import "../../estilo/oraculo-canais.css";

// página inicial do Oráculo: a carteira de canais e os conteúdos, com os dados guardados na pasta do MOTOR MORPH
export default function Producao({ query, ir }) {
  const oraculo = useOraculo(query);
  const reduzir = useReducedMotionConfig();
  const [faixa, setFaixa] = useFaixa("motor_morph.faixa.oraculo-producao");
  const [editorCanal, setEditorCanal] = useState(null);
  const [editorConteudo, setEditorConteudo] = useState(null);
  const vazio = !oraculo.carregando && !oraculo.erro && oraculo.canais.length === 0;
  const comCanais = oraculo.canais.length > 0;

  const canalSalvo = salvo => {
    if (editorCanal && editorCanal.canal) return;
    // canal novo abre na ficha, como no Oráculo antigo, para já preencher o briefing
    oraculo.escolher(salvo.id);
    if (ir) ir("/oraculo/ficha");
  };

  return (
    <div className="or-tela">
      <OraculoTopo atual="/oraculo" titulo="Oráculo" oraculo={oraculo} comTodos
        subtitulo="Os seus canais e tudo o que cada um vai publicar, da ideia ao ar.">
        {comCanais && <ImportarCanais oraculo={oraculo} className="bt bt-fantasma" />}
        {comCanais && (
          <button type="button" className="bt bt-fantasma" data-fn="oraculo_canal" onClick={() => setEditorCanal({})}>
            <Plus className="ico ico-p" aria-hidden="true" />Novo canal
          </button>
        )}
        <button type="button" className="bt bt-fantasma bt-icone" aria-expanded={faixa} onClick={() => setFaixa(!faixa)}
          aria-label="O que esta tela faz" title="O que esta tela faz">
          <Info className="ico" />
        </button>
      </OraculoTopo>

      <Faixa aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> a carteira com todos os seus canais e os conteúdos de cada um, com o estado e a data.
        Tudo fica guardado na pasta do MOTOR MORPH, neste computador. A planilha preenchida pelo MOTOR MORPH a cada etapa vem em breve.
      </Faixa>

      {vazio && (
        <>
          <motion.section className="vazio or-vazio oc-comeco" aria-label="Começar" data-fn="oraculo_sem_exemplos" {...entrada(reduzir, 0, true)}>
            <span className="vazio-ico" aria-hidden="true"><Sparkles className="ico" /></span>
            <h3>O Oráculo começa vazio</h3>
            <p>
              Não vem nenhum canal de exemplo. Crie o seu primeiro canal, importe canais de um arquivo do Oráculo (JSON)
              ou traga o que você guardou no Oráculo antigo, logo abaixo.
            </p>
            <div className="or-pontes">
              <button type="button" className="bt bt-principal" data-fn="oraculo_canal" onClick={() => setEditorCanal({})}>
                <Plus className="ico ico-p" aria-hidden="true" />Criar canal
              </button>
              <ImportarCanais oraculo={oraculo} />
            </div>
          </motion.section>
          <div className="oc-trazer"><Trazer aoTrazido={oraculo.recarregar} /></div>
        </>
      )}

      {comCanais && (
        <>
          <div className="grade-2">
            <div className="oc-pilha">
              <Carteira oraculo={oraculo} aoEditar={canal => setEditorCanal({ canal })} />
              <Conteudos oraculo={oraculo}
                aoNovo={() => setEditorConteudo({ canalId: oraculo.canal ? oraculo.canal.id : "" })}
                aoEditar={item => setEditorConteudo({ post: item.post, canalId: item.canal.id })} />
            </div>
            <aside className="pilha or-lado" aria-label="Lembretes">
              <Secretaria />
            </aside>
          </div>
          <details className="oc-antigo">
            <summary>Dados do Oráculo antigo</summary>
            <div className="oc-trazer"><Trazer aoTrazido={oraculo.recarregar} /></div>
          </details>
        </>
      )}

      {editorCanal && (
        <EditorCanal oraculo={oraculo} canal={editorCanal.canal} aoFechar={() => setEditorCanal(null)} aoSalvo={canalSalvo} />
      )}
      {editorConteudo && (
        <EditorConteudo oraculo={oraculo} conteudo={editorConteudo.post} canalId={editorConteudo.canalId}
          aoFechar={() => setEditorConteudo(null)} />
      )}
    </div>
  );
}

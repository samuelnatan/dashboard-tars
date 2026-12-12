// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowRight, Check, Plus, VenetianMask, Zap } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { BASES, PASSOS, cascata } from "./dados.js";

export default function CriarEstilo() {
  const [base, setBase] = useState("");
  const reduzir = useReducedMotionConfig();
  return (
    <>
      <ol className="ek-passos" aria-label="Passos do assistente">
        {PASSOS.map((p, i) => (
          <motion.li key={p.titulo} className={i === 0 ? "ek-passo ativo" : "ek-passo"} aria-current={i === 0 ? "step" : undefined} {...cascata(i, reduzir)}>
            <span className="ek-passo-num">{i + 1}</span>
            <span className="ek-passo-txt"><b>{p.titulo}</b><small>{p.dica}</small></span>
          </motion.li>
        ))}
      </ol>

      <div className="ek-via-mimico">
        <VenetianMask className="ico" />
        <p><strong>Tem um vídeo com o visual que você quer?</strong> No Mímico, “Copiar o visual” vai estudar o vídeo e entregar o estilo aqui, pronto para conferir.</p>
        <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
          Copiar o visual<span className="selo selo-breve">em breve</span>
        </button>
      </div>

      <div className="ek-corpo">
        <section className="cartao ek-assistente" aria-label="Passo 1: base do estilo">
          <div className="ek-assist-cab">
            <div>
              <h2 className="titulo-secao">Escolha a base do estilo</h2>
              <p className="texto-p">A base define o jeito do desenho. Depois você ajusta cores e traço.</p>
            </div>
            <span className="selo">{BASES.length} bases</span>
          </div>

          <div className="ek-bases" data-fn="turbo_kit_estilo">
            {BASES.map((b, i) => {
              const ativo = base === b.nome;
              return (
                <motion.button key={b.nome} type="button" aria-pressed={ativo} onClick={() => setBase(b.nome)}
                  className={"ek-base" + (b.nova ? " ek-base-nova" : "") + (ativo ? " ativo" : "")}
                  {...cascata(i, reduzir)} whileHover={reduzir ? undefined : { y: -2 }}>
                  <span className="ek-base-marca" aria-hidden="true"><Check className="ico" /></span>
                  <span className="ek-base-amostra" style={b.fundo ? { background: b.fundo } : undefined} aria-hidden="true">
                    {b.nova && <span className="ek-nova-ico"><Plus className="ico" /></span>}
                  </span>
                  <span className="ek-base-textos">
                    <span className="ek-base-nome">{b.nome}</span>
                    <span className="ek-base-desc">{b.desc}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>

          <div className="ek-assist-pe">
            <p className="texto-p">Passo 1 de 4 · escolher a base já aparece na prévia; os próximos passos ainda não existem.</p>
            <div className="fila">
              <a href={hrefDe("/estilos")} className="bt bt-fantasma">Cancelar</a>
              <button type="button" className="bt" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
                Próximo: Referências<ArrowRight className="ico" /><span className="selo selo-breve">em breve</span>
              </button>
            </div>
          </div>
        </section>

        <aside className="cartao ek-previa" aria-label="Prévia do estilo">
          <div className="cartao-cab">
            <h2 className="titulo-secao">Prévia</h2>
            <span className="selo" aria-live="polite">{base || "Sem base"}</span>
          </div>
          <div className="mini-169 tom-roxo"><span className="mini-rotulo">Cena de teste · ainda não gerada</span></div>
          <div className="ek-previa-baixo">
            <div className="mini-916 tom-roxo" />
            <ul className="ek-resumo">
              <li><span className="rotulo">Base</span><b>{base || "Nenhuma ainda"}</b></li>
              <li><span className="rotulo">Referências</span><b>Nenhuma ainda</b></li>
              <li><span className="rotulo">Ajustes</span><b>Padrão</b></li>
              <li><span className="rotulo">Cena</span><b>Ainda não disponível</b></li>
            </ul>
          </div>
          <button type="button" className="bt bt-principal ek-previa-bt" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
            <Zap className="ico" />Gerar teste<span className="selo selo-breve">em breve</span>
          </button>
          <p className="texto-p ek-centro">1 cena 16:9 e 1 cena 9:16 na sua placa · ~1 min, estimativa</p>
          <div className="ek-previa-depois">
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
              Aplicar a um projeto<span className="selo selo-breve">em breve</span>
            </button>
            <p className="texto-p">Libera depois do teste conferido. O estilo aprovado entra em Estilos de animação.</p>
          </div>
        </aside>
      </div>
    </>
  );
}

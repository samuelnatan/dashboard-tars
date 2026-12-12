// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, Cpu } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { CASCATA, ITEM } from "./comum.js";
import { DoisToques } from "./PdPecas.jsx";

const PONTO = { ok: "ponto", atencao: "ponto atraso" };
const SELO = { ok: ["selo selo-ok", "✓ certo"], atencao: ["selo selo-atraso", "! atenção"] };
const JEITOS = [[true, "100% automático"], [false, "Passo a passo"]];

export default function PdLado({ id, p, ocupado, aoConferir, aoAuto }) {
  const reduzir = useReducedMotionConfig();
  const rev = (p.revisao || []).filter(r => r.item);
  const pend = ((p.revisao || []).find(r => r.pendencias) || {}).pendencias || [];
  const auto = !!p.automatico, anim = !!(p.entrada || {}).animado;
  return (
    <div className="pd-lado">
      <section className="cartao compacto" aria-label="Revisão automática" data-fn="pr_revisao_auto">
        <div className="cartao-cab">
          <span className="rotulo">Revisão automática</span>
          {pend.length > 0 && <span className="selo selo-atraso">⚠ {pend.length} pendência{pend.length > 1 ? "s" : ""}</span>}
        </div>
        {rev.length ? (
          <motion.ul variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
            {rev.map((r, i) => {
              const [cls, txt] = SELO[r.estado] || ["selo", "a verificar"];
              return (
                <motion.li key={i} variants={ITEM} className="pd-aviso">
                  <span className={PONTO[r.estado] || "ponto lilas"} />
                  <span className="pd-aviso-texto"><strong>{r.item}</strong>{r.detalhe && <span>{r.detalhe}</span>}</span>
                  <span className={cls}>{txt}</span>
                </motion.li>
              );
            })}
          </motion.ul>
        ) : <p className="texto-p">Aparece depois das etapas.</p>}
        {pend.length > 0 && <p className="texto-p pd-at">{pend.length} pendência(s) para conferir: {pend.slice(0, 3).map(a => a.mensagem).join(" · ")}</p>}
        <div className="pd-cartao-pe">
          <DoisToques className="bt bt-pequeno" data-fn="pr_conferir" title={anim ? "A conferência por cena não vale para o vídeo 100% animado" : p.video ? "Confere o vídeo com medidas e com a IA" : "Monte o vídeo primeiro"}
            disabled={anim || !p.video || ocupado === "conferir"} sim="Sim, conferir" aviso="Usa a placa de vídeo e a IA nos trechos em dúvida." aoConfirmar={aoConferir}>
            <Check className="ico ico-p" />Conferir o vídeo agora
          </DoisToques>
          <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="prod_conferencia_automatica">
            Conferência da produção: lugar e assunto certos cena a cena, ritmo e continuidade<span className="selo selo-breve">em breve</span></button>
          <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="prod_diretor_de_troca">
            Cena recusada 2 vezes vai para o Diretor de troca<span className="selo selo-breve">em breve</span></button>
        </div>
      </section>

      <section className="cartao compacto" aria-label="Jeito de produzir">
        <div className="cartao-cab"><span className="rotulo">Jeito de produzir</span></div>
        <LayoutGroup id="pd-jeito">
          <div className="segmentos seg-anim" role="radiogroup" aria-label="Jeito de produzir">
            {JEITOS.map(([v, n]) => (
              <button key={n} type="button" role="radio" aria-checked={auto === v} className={auto === v ? "ativo" : ""}
                disabled={ocupado === "auto"} onClick={() => { if (auto !== v) aoAuto(v); }}>
                {auto === v && <motion.span layoutId="pd-jeito-pilula" className="seg-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                {n}
              </button>
            ))}
          </div>
        </LayoutGroup>
        <p className="texto-p pd-dica" aria-live="polite">{auto ? "A Motor MORPH segue sozinha até o fim." : anim ? "Para no roteiro; depois da voz, a animação segue sozinha." : "Você aprova cada bloco antes de seguir."}</p>
        <div className="pd-opcao-linha">
          <div><strong>Como seguir após a revisão</strong><span>Escolhido na etapa Ideia</span></div>
          <a className="texto-p" href={hrefDe("/p/" + U(id) + "/ideia")} data-fn="pr_modo_apos_revisao">mudar o modo</a>
        </div>
        <div className="pd-opcao-linha">
          <div><strong>Avisar quando terminar</strong><span>Aviso no computador: pronto, falhou ou parou</span></div>
          <span className="fila"><span className="selo selo-breve">em breve</span>
            <button type="button" className="pd-chave" role="switch" aria-checked="false" disabled aria-disabled="true" aria-label="Avisar quando terminar" /></span>
        </div>
      </section>

      <section className="cartao compacto" aria-label="Placa de vídeo">
        <div className="cartao-cab"><span className="rotulo">Placa de vídeo</span><Cpu className="ico ico-p" /></div>
        <p className="texto-p">Memória e fila da placa: ainda não disponível nesta tela. O estado da placa aparece no cartão do painel.</p>
        <dl className="pd-dados">
          <div><dt>Processador</dt><dd>só organização</dd></div>
          <div><dt>Regra</dt><dd>Uma tarefa pesada por vez</dd></div>
        </dl>
        <button type="button" className="bt bt-pequeno pd-largo" disabled aria-disabled="true">
          Liberar a placa (descarregar a voz)<span className="selo selo-breve">em breve</span></button>
      </section>
    </div>
  );
}

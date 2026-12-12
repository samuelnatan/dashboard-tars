// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ChevronDown, Cpu, Mic, Pause, Play } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Escolha from "./Escolha.jsx";
import TrocarVoz from "./TrocarVoz.jsx";
import { ABRE, DESIGN, IDIOMAS, NOME_IDIOMA, amostra, faladoDiferente, iniciais, nomeIdioma, sotaque, useMovimento, virgula } from "./comum.js";

const COMO = [["clone", "Clonar uma voz"], ["design", "Criar por descrição"], ["auto", "Automática"]];
const PAUSAS = [["curtas", "Curtas"], ["padrao", "Padrão"], ["longas", "Longas"], ["modelo", "Do modelo"]];
const PASSOS = [[8, "Rápido (8)"], [16, "Equilibrado (16)"], [32, "Estúdio (32)"]];

export default function VozCartao({ v, mudar, mudarAjuste, vozes, favs, erroVozes, aoTentarVozes, aoEscolher, tocador, gerando, ocupado, aoGerar, aoFrase, vozRef, erroVoz }) {
  const m = useMovimento();
  const [mais, setMais] = useState(false);
  const a = v.ajustes;
  const vel = +a.speed || 1;
  const chave = v.voz ? "amostra-" + v.voz.id : "";
  const idiomaTexto = (NOME_IDIOMA[v.idioma] || v.idioma || "").toLowerCase();
  const parado = gerando || !!ocupado;
  return (
    <section className="cartao voz-cartao" aria-label="Voz e ajustes">
      <div className="cartao-cab">
        <span className="rotulo">Voz</span>
        <TrocarVoz vozes={vozes} favs={favs} atual={v.voz && v.voz.id} erro={erroVozes} aoTentar={aoTentarVozes} aoEscolher={aoEscolher} />
      </div>

      <div className="ajuste" data-fn="vz_como">
        <span className="rotulo" id="vz-r-como">Como</span>
        <Escolha rotuloId="vz-r-como" grupo="como" classe="chips quebra" item="chip" opcoes={COMO} valor={v.modo} aoMudar={k => mudar("modo", k)} />
      </div>

      {v.modo === "clone" && (v.voz ? (
        <div className="voz-linha" data-fn="vz_voz_escolhida">
          <span className="voz-iniciais" aria-hidden="true">{iniciais(v.voz.nome)}</span>
          <div className="voz-texto">
            <div className="voz-nome">{v.voz.nome}</div>
            <div className="texto-p">{[v.voz.idioma && nomeIdioma(v.voz.idioma), virgula(a.speed) + "×", a.num_step + " passos"].filter(Boolean).join(" · ")}</div>
          </div>
          <button type="button" className="bt bt-icone bt-pequeno" onClick={() => tocador.tocar(chave, amostra(v.voz))}
            aria-label={tocador.chave === chave ? "Parar a amostra" : "Ouvir a amostra"} title={tocador.chave === chave ? "Parar a amostra" : "Ouvir a amostra"}>
            {tocador.chave === chave ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}
          </button>
        </div>
      ) : (
        <div className="voz-linha" data-fn="vz_voz_escolhida">
          <div className="voz-texto">
            <div className="voz-nome">Nenhuma voz escolhida</div>
            <div id="vz-voz-erro" className={"texto-p" + (erroVoz ? " dica-erro" : "")}>Escolha uma voz na Biblioteca primeiro.</div>
          </div>
          <a ref={vozRef} className="bt bt-pequeno" href={hrefDe("/voz/biblioteca")} aria-describedby="vz-voz-erro">Escolher na Biblioteca</a>
        </div>
      ))}

      {v.modo === "design" && (
        <div className="ajuste" data-fn="vz_como">
          <span className="rotulo">Atributos</span>
          <div className="atributos">
            {DESIGN.map(([k, nome, ops]) => (
              <label key={k}>
                <span className="texto-p">{nome}</span>
                <select className="campo campo-p" value={(v.design || {})[k] || ""} onChange={e => mudar("design", { ...(v.design || {}), [k]: e.target.value })}>
                  {ops.map(([o, r]) => <option key={o} value={o}>{r}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="rotulo" htmlFor="vz-instr">Descrição extra</label>
          <textarea className="campo" id="vz-instr" rows={3} value={v.instrucao} onChange={e => mudar("instrucao", e.target.value)}
            placeholder="opcional, em inglês, como o modelo entende (ex.: calm, warm)" />
          <p className="texto-p">A voz é criada pela descrição. Gostou? Salve na <a href={hrefDe("/voz/biblioteca")}>Biblioteca</a>.</p>
        </div>
      )}
      {v.modo === "auto" && <p className="texto-p">O motor escolhe a voz sozinho.</p>}

      <div className="ajuste" data-fn="vz_tres_escolhas_do_motor">
        <label className="rotulo" htmlFor="vz-falado">Idioma falado</label>
        <select className="campo campo-p" id="vz-falado" value={v.falado} onChange={e => mudar("falado", e.target.value)}>
          {[["", "Igual ao do texto"], ...IDIOMAS.slice(1)].map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
        </select>
        {faladoDiferente(v) ? (
          <p className="aviso-voz atencao" role="alert">Atenção: o idioma falado está diferente do idioma do texto. Assim a fala costuma sair errada, porque o motor lê o texto como se fosse de outra língua. Para ter sotaque, deixe o idioma falado igual ao do texto e escolha na biblioteca uma voz de outro idioma.</p>
        ) : sotaque(v) ? (
          <p className="aviso-voz">Sotaque de propósito: a voz é de {nomeIdioma(v.voz.idioma).toLowerCase()} e o texto está em {idiomaTexto}, então a narração sai em {idiomaTexto} com sotaque (é assim que se cria uma persona). O Whisper não vai reprovar os blocos por isso.</p>
        ) : null}
      </div>

      <div className="ajuste" data-fn="vz_qualidade">
        <div className="ajuste-cab">
          <label className="rotulo" htmlFor="vz-vel">Velocidade</label>
          <span className="ajuste-valor">{vel.toFixed(2).replace(".", ",")}×</span>
        </div>
        <input type="range" className="faixa" id="vz-vel" min="0.5" max="1.5" step="0.05" value={vel} style={{ "--v": (vel - 0.5) * 100 + "%" }}
          onChange={e => mudarAjuste("speed", +e.target.value)} />
        <div className="ajuste-pontas"><span>Mais lenta</span><span>Mais rápida</span></div>
      </div>

      <div className="ajuste" data-fn="vz_pausas">
        <span className="rotulo" id="vz-r-pausas">Pausas</span>
        <Escolha rotuloId="vz-r-pausas" grupo="pausas" classe="segmentos seg-grade seg-2x2" opcoes={PAUSAS} valor={v.pausas} aoMudar={k => mudar("pausas", k)} />
        <span className="texto-p">Mudam o respiro entre orações, frases e parágrafos.</span>
      </div>

      <div className="mais-ajustes">
        <button type="button" className="abre" aria-expanded={mais} aria-controls="vz-mais" onClick={() => setMais(!mais)}>
          <ChevronDown className="ico ico-p gira" />Mais ajustes
        </button>
        <AnimatePresence initial={false}>
          {mais && (
            <motion.div id="vz-mais" className="mais-envolve" {...ABRE} transition={m.altura}>
              <div className="mais-corpo">
                <div className="ajuste" data-fn="vz_qualidade">
                  <span className="rotulo" id="vz-r-passos">Qualidade</span>
                  <Escolha rotuloId="vz-r-passos" grupo="passos" classe="segmentos seg-grade seg-3" opcoes={PASSOS} valor={+a.num_step} aoMudar={k => mudarAjuste("num_step", k)} />
                  <span className="texto-p">Passos (mais = mais limpo e mais lento) · agora: {a.num_step}</span>
                </div>
                <label className="linha-chave" data-fn="vz_revisao_whisper">
                  <input type="checkbox" className="chave" checked={!!v.revisar} onChange={() => mudar("revisar", !v.revisar)} />
                  <span><strong>Revisão por escuta, bloco a bloco</strong><span className="texto-p">o Whisper ouve cada bloco e refaz o que sair errado (até 2×)</span></span>
                </label>
                <a href={hrefDe("/voz/ajustes")} className="link-p">Todos os ajustes do motor<ArrowRight className="ico ico-p" /></a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="acoes-gerar" data-fn="vz_gerar">
        <button type="button" className="bt" onClick={aoFrase} disabled={parado} title="Gera só a primeira frase do texto, na placa de vídeo">
          <Play className="ico ico-p" /><span>{ocupado === "frase" ? "Gerando a primeira frase…" : "Ouvir uma frase antes"}</span>
        </button>
        <button type="button" className="bt bt-principal bt-gerar" onClick={aoGerar} disabled={parado}>
          <Mic className="ico" /><span>{gerando || ocupado === "gerar" ? "Gerando a narração…" : "Gerar a narração"}</span>
        </button>
      </div>
      <p className="texto-p gerar-nota"><Cpu className="ico ico-p" />Tudo feito no seu computador, na placa de vídeo</p>
    </section>
  );
}

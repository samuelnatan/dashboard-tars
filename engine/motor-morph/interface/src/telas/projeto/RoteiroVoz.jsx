// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines, Check, Mic, Pause, Play } from "lucide-react";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { frase, seg } from "./comum.js";
import { PROVEDOR, amostraVoz, motorDe, nomeVoz, notaQuem, quemNarra, vozAtual } from "./dadosRoteiro.js";

// lado direito: a voz escolhida (trocar fica na tela da Voz) e a aprovação do roteiro
export default function RoteiroVoz({ p, id, config, aprov, editado, rodando, ocupado, aviso, aoAprovar }) {
  const avisar = useAvisar();
  const e = p.entrada || {};
  const padrao = config && config.dados ? config.dados.voz_motor : "";
  const quem = quemNarra(e, padrao), motor = motorDe(e, padrao);
  const nome = nomeVoz(e, padrao), vid = vozAtual(e);
  const podeOuvir = !!vid && quem === "motor" || (!!vid && motor === "fish" && quem === "api");
  const voz = hrefDe("/p/" + U(id) + "/voz");
  const [tocando, setTocando] = useState(false);
  const [confirma, setConfirma] = useState("");
  const audio = useRef(null);
  useEffect(() => () => { if (audio.current) audio.current.pause(); }, []);

  const ouvir = () => {
    const a = audio.current || (audio.current = new Audio());
    if (tocando) { a.pause(); return; }
    a.onended = () => setTocando(false);
    a.onpause = () => setTocando(false);
    a.src = amostraVoz(vid);
    a.play().then(() => setTocando(true)).catch(() => { setTocando(false); avisar("Não consegui tocar esta voz.", "erro"); });
  };
  const aprovar = irVoz => {
    const k = irVoz ? "narrar" : "salvar";
    if (aviso && confirma !== k) { setConfirma(k); return; }
    setConfirma("");
    aoAprovar(irVoz);
  };
  const chip = k => "chip" + (quem === k ? " ativo" : "");
  const atual = k => (quem === k ? "true" : undefined);

  return (
    <aside className="lado pilha" aria-label="Voz e aprovação">
      <section className="cartao voz-cartao" aria-label="Voz">
        <div className="cartao-cab">
          <h2 className="titulo-secao">Voz</h2>
          <a href={hrefDe("/voz/biblioteca")} className="texto-p">Todas as vozes</a>
        </div>

        <div className="grupo-lado">
          <span className="rotulo">Quem narra</span>
          <div className="chips quebra" role="group" aria-label="Quem narra (trocar abre a tela da Voz)" data-fn="nv_quem_narra">
            <a className={chip("motor")} aria-current={atual("motor")} href={voz}>Motor do MOTOR MORPH</a>
            <a className={chip("api")} aria-current={atual("api")} href={voz}>Voz por API</a>
            {!estaFora("voz_nuvem") && <a className={chip("nuvem")} aria-current={atual("nuvem")} href={voz} data-fn="nv_voz_edge">Voz grátis da nuvem</a>}
            <a className={chip("pronta")} aria-current={atual("pronta")} href={voz} data-fn="nv_voz_enviar_audio">Narração pronta</a>
          </div>
          <p className="texto-p">{notaQuem(e, padrao)}</p>
          <p className="texto-p texto-3">Idioma do texto: {e.idioma || "Português (Brasil)"}</p>
        </div>

        <div className="divisor" />
        <div className="grupo-lado">
          <span className="rotulo">Voz escolhida</span>
          <div className="voz-atual">
            <span className="voz-avatar"><AudioLines className="ico" /></span>
            <span className="voz-texto">
              <span className="voz-nome-linha">
                <span className="voz-nome">{nome || "Nenhuma voz escolhida ainda"}</span>
                {nome && <span className="selo selo-ok">Escolhida</span>}
              </span>
              <span className="texto-p reticencias">{nome ? "vale para a narração deste vídeo" : "escolha na tela da Voz"}</span>
            </span>
            {podeOuvir && (
              <button type="button" className={"bt-ouvir" + (tocando ? " tocando" : "")} aria-pressed={tocando} onClick={ouvir}
                aria-label={tocando ? "Parar a voz escolhida" : "Ouvir a voz escolhida"} title={tocando ? "Parar" : "Ouvir"}>
                {tocando ? <Pause className="ico" /> : <Play className="ico" />}
              </button>
            )}
          </div>
          <div className="links-voz">
            <a href={voz} data-fn="nv_voz_ouvir_usar">Procurar e trocar a voz</a>
            <a href={hrefDe("/voz/biblioteca")} data-fn="nv_voz_clonar">Clonar uma voz nova</a>
          </div>
          {p.voz && (
            <div className="rt-pronta" role="status">
              <span><strong>Narração pronta</strong> · {PROVEDOR[p.voz.provedor] || p.voz.provedor || ""} · {seg(p.voz.duracao)} de áudio</span>
              <a className="bt bt-pequeno" href={hrefDe("/p/" + U(id) + "/producao")} data-fn="nv_seguir">Seguir para a produção<ArrowRight className="ico ico-p" /></a>
            </div>
          )}
        </div>

        <div className="divisor" />
        <div className="grupo-lado em-breve">
          <span className="rotulo">Vozes parecidas com a referência <span className="selo selo-breve">em breve</span></span>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">Procurar vozes parecidas</button>
          <p className="texto-p texto-3">Compara com a narração da referência. Não clona ninguém.</p>
        </div>

        <div className="divisor" />
        <div className="grupo-lado em-breve">
          <span className="rotulo">Ritmo e pausas <span className="selo selo-breve">em breve</span></span>
          <div className="ajuste">
            <div className="ajuste-cab"><label htmlFor="rt-ritmo">Velocidade</label></div>
            <input type="range" id="rt-ritmo" min="0.8" max="1.2" step="0.05" defaultValue="1" disabled aria-disabled="true" />
            <div className="marcas"><span>Mais lento</span><span>Mais rápido</span></div>
          </div>
          <div className="segmentos pausas" role="group" aria-label="Pausas">
            {["Curtas", "Padrão", "Longas", "Do modelo"].map(x => <button key={x} type="button" disabled aria-disabled="true">{x}</button>)}
          </div>
          <label className="chave">
            <input type="checkbox" disabled aria-disabled="true" />
            <span className="trilho" aria-hidden="true" />
            <span className="chave-texto"><strong>Conferir a fala de cada bloco</strong><span>Ouve cada bloco e refaz o que sair errado (até 2×).</span></span>
          </label>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Play className="ico ico-p" />Ouvir uma frase antes</button>
        </div>

        <p className="status-voz" role="status">
          <span className={rodando ? "ponto lilas" : "ponto desligado"} />
          <span>{rodando ? `${frase(p)} · esta tela atualiza sozinha` : "A narração usa a placa de vídeo por alguns minutos, na tela da Voz."}</span>
          <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">Liberar a placa<span className="selo selo-breve">em breve</span></button>
        </p>
      </section>

      <div className="pilha aprovar">
        <button type="button" className="bt bt-principal" onClick={() => aprovar(true)} disabled={rodando || !!ocupado}>
          <Mic className="ico" />{ocupado === "narrar" ? "Aprovando…" : confirma === "narrar" ? "Sim, aprovar e narrar" : "Aprovar o roteiro e narrar"}
        </button>
        <button type="button" className="bt" onClick={() => aprovar(false)} disabled={rodando || !!ocupado} data-fn="rv_editar">
          <Check className="ico ico-p" />{ocupado === "salvar" ? "Salvando…" : confirma === "salvar" ? "Sim, salvar e aprovar"
            : editado ? "Salvar e aprovar o roteiro" : aprov ? "Aprovar de novo" : "Aprovar o roteiro"}
        </button>
        {confirma && (
          <div className="rt-confirma" role="alert">
            <p>{aviso}</p>
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirma("")}>Não</button>
          </div>
        )}
        <p className="texto-p">Aprove o roteiro antes de narrar. Se só aprovar, você narra depois.</p>
        <a className="bt bt-fantasma bt-pequeno" href={voz} data-fn="rv_narrar">Ir para a Voz e narrar<ArrowRight className="ico ico-p" /></a>
      </div>
    </aside>
  );
}

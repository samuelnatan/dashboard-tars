// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, Cloud, Plus, Upload } from "lucide-react";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { MOTORES, notaMotor } from "./dadosVoz.js";

// cartão "Quem narra": motor, a lista de vozes (children) e as outras formas de narrar
export default function VozQuem({ motorTela, aoMotor, ocupado, edge, aoNuvem, podeImportar, motivo, aoImportar, children }) {
  const reduzir = useReducedMotionConfig();
  return (
    <section className="cartao voz-quem" aria-labelledby="voz-quem-titulo" data-fn="vz_voz_escolhida">
      <div className="cartao-cab quebra">
        <div>
          <span className="rotulo">7 · A voz · biblioteca de vozes</span>
          <h2 className="titulo-secao" id="voz-quem-titulo">Quem narra</h2>
        </div>
      </div>

      <span className="rotulo voz-rot">Motor</span>
      <LayoutGroup id="voz-motor">
        <div className="segmentos voz-motores" role="group" aria-label="Motor de voz">
          {MOTORES.map(([k, n]) => (
            <button key={k} type="button" className={k === motorTela ? "voz-seg-on" : ""} aria-pressed={k === motorTela}
              disabled={!!ocupado} onClick={() => aoMotor(k)}>
              {k === motorTela && <motion.span layoutId="voz-motor-pilula" className="voz-pilula" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
              <span className="voz-seg-txt">{n}</span>
            </button>
          ))}
        </div>
      </LayoutGroup>
      <p className="voz-nota">{notaMotor(motorTela)}</p>

      {children}

      <span className="rotulo voz-rot">Outras formas de narrar</span>
      <ul className="linhas encaixe">
        {/* versão sem o pacote da voz da nuvem: escolher a opção derrubaria a narração */}
        {!estaFora("voz_nuvem") && <li className={"linha voz-linha" + (edge ? " on" : "")}>
          <span className="voz-bola" aria-hidden="true"><Cloud className="ico ico-p" /></span>
          <div className="linha-texto voz-livre">
            <p className="linha-titulo">Voz da nuvem (Edge TTS)</p>
            <p className="linha-meta">aviso: o texto do roteiro vai para um serviço da Microsoft pela internet · voz pronta, sem clonar · não usa a placa para narrar</p>
          </div>
          <div className="linha-fim">
            {edge ? <span className="selo selo-ok"><Check className="ico" />Escolhida</span>
              : <button type="button" className="bt bt-pequeno" onClick={aoNuvem} disabled={!!ocupado}>Usar</button>}
          </div>
        </li>}
        <li className="linha voz-linha">
          <span className="voz-bola" aria-hidden="true"><Upload className="ico ico-p" /></span>
          <div className="linha-texto voz-livre">
            <p className="linha-titulo">Usar um áudio seu</p>
            <p className="linha-meta">narração gravada ou gerada fora · .wav .mp3 .flac .ogg .m4a .aac · entra no lugar da voz do MOTOR MORPH</p>
            {!podeImportar && <p className="linha-meta voz-motivo">{motivo}</p>}
          </div>
          <div className="linha-fim">
            <button type="button" className="bt bt-pequeno" data-fn="nv_voz_enviar_audio" onClick={aoImportar}
              disabled={!podeImportar || !!ocupado} title={podeImportar ? undefined : motivo}>Importar narração pronta</button>
          </div>
        </li>
        <li className="linha voz-linha">
          <span className="voz-bola" aria-hidden="true"><Plus className="ico ico-p" /></span>
          <div className="linha-texto voz-livre">
            <p className="linha-titulo">Clonar uma voz nova</p>
            <p className="linha-meta">áudio limpo · a sua voz ou com autorização</p>
          </div>
          <div className="linha-fim">
            <a className="bt bt-pequeno" href={hrefDe("/voz/biblioteca")} data-fn="vz_clonar">Enviar áudio</a>
          </div>
        </li>
      </ul>
    </section>
  );
}

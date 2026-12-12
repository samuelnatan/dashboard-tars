// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion } from "motion/react";
import { Info, MessageSquare, Pencil, Target, Undo2 } from "lucide-react";
import { dataLegivel, iconeEtapa, nomeEtapa, origemDe, textoAlcance } from "./dados.js";

const SUAVE = [0.2, 0.7, 0.2, 1];

export default function Regra({ r, i, ocupado, aoDesfazer, mov }) {
  const [confirmar, setConfirmar] = useState(false);
  const Ico = iconeEtapa(r.etapa);
  const alc = textoAlcance(r.alcance);
  const origem = origemDe(r);
  // deu certo: o cartão sai da lista; deu errado: volta ao botão de desfazer
  const sim = async () => { const ok = await aoDesfazer(r); if (!ok) setConfirmar(false); };

  return (
    <motion.article className="cartao compacto ap-regra" layout={mov ? "position" : false}
      initial={mov ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: SUAVE, delay: mov ? Math.min(i, 12) * 0.04 : 0 } }}
      exit={mov ? { opacity: 0, scale: 0.97, transition: { duration: 0.2 } } : undefined}
      whileHover={mov ? { y: -2 } : undefined}>
      <div className="ap-regra-topo">
        <span className="selo"><Ico className="ico" aria-hidden="true" />{nomeEtapa(r.etapa)}</span>
        <span className="ap-liga em-breve" aria-disabled="true" data-fn="motor_morph_aprendeu">
          <span>Ligada</span>
          <button type="button" className="ap-chave" role="switch" aria-checked="true" disabled aria-label="Ligar ou desligar esta regra (em breve)" />
          <span className="selo selo-breve">em breve</span>
        </span>
      </div>

      <p className="ap-regra-texto">{r.regra}</p>

      <div className="ap-regra-meta">
        <span className={alc.proprio ? "ap-alcance ap-proprio" : "ap-alcance"}>
          <Target className="ico ico-p" aria-hidden="true" />
          <span className="reticencias" title={alc.texto}>{alc.texto}</span>
        </span>
      </div>
      {r.aviso && <p className="ap-aviso"><Info className="ico ico-p" aria-hidden="true" />{r.aviso}</p>}

      <div className="ap-regra-pe">
        <span className="ap-origem">
          <MessageSquare className="ico ico-p" aria-hidden="true" />
          <span className="reticencias" title={origem}>{origem}</span>
        </span>
        {r.quando && <span className="ap-data">{dataLegivel(r.quando)}</span>}
        {confirmar ? (
          <span className="ap-confirmar" role="group" aria-label="Confirmar desfazer">
            <button type="button" className="bt bt-pequeno ap-sim" onClick={sim} disabled={ocupado}>
              {ocupado ? "Desfazendo…" : "Sim, desfazer"}
            </button>
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirmar(false)} disabled={ocupado} autoFocus>Não</button>
          </span>
        ) : (
          <>
            <button type="button" className="bt bt-fantasma bt-pequeno ap-editar em-breve" disabled aria-disabled="true"
              aria-label="Editar a regra (em breve)" data-fn="motor_morph_aprendeu">
              <Pencil className="ico ico-p" aria-hidden="true" /><span className="selo selo-breve">em breve</span>
            </button>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno ap-desfazer" onClick={() => setConfirmar(true)}
              disabled={ocupado} aria-label="Desfazer a regra" title="Desfazer a regra" data-fn="conversa_desfazer_regra">
              <Undo2 className="ico ico-p" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </motion.article>
  );
}

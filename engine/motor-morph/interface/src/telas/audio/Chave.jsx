// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// chave liga/desliga do protótipo: o texto ao lado diz o estado, não só a cor
export default function Chave({ ligada, aoMudar, rotulo, on = "Ligada", off = "Desligada", disabled = false }) {
  return (
    <button type="button" className="au-chave" role="switch" aria-checked={!!ligada} aria-label={rotulo} title={rotulo}
      disabled={disabled} onClick={() => aoMudar(!ligada)}>
      <span className="au-chave-trilho" aria-hidden="true" /><span className="au-chave-txt">{ligada ? on : off}</span>
    </button>
  );
}

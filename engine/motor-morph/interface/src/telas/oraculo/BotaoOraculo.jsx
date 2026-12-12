// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { hrefDe } from "../../rota.js";

// atalho para uma tela do Oráculo dentro do MOTOR MORPH (antes era a ponte que abria o programa antigo noutra aba)
export default function BotaoOraculo({ oraculo, para = "/oraculo", dica, className = "bt", children, ...resto }) {
  return <a className={className} href={hrefDe(para)} title={dica} {...resto}>{children}</a>;
}

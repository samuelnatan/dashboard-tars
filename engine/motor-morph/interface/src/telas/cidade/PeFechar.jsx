// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// rodapé das janelas do Reinado: o botão "Fechar" (a casca Janela já aceita um rodapé; o X do topo continua)
export default function PeFechar({ aoFechar }) {
  return <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>;
}

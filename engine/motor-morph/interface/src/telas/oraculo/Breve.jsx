// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// o que o desenho prevê e ainda não existe: aparece no lugar certo, desligado, com o selo
export default function Breve({ className = "bt", children, ...resto }) {
  return (
    <button type="button" className={className + " em-breve"} disabled aria-disabled="true" {...resto}>
      {children}<span className="selo selo-breve">em breve</span>
    </button>
  );
}

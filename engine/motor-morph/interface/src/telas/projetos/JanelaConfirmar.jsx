// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";

// confirmação de ação que apaga de vez (Aprovado, fechar e Limpar render)
export default function JanelaConfirmar({ titulo, botao, aoSalvar, aoFechar, children }) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);
  const salvar = async () => {
    if (ocupado) return;
    setOcupado(true);
    try { await aoSalvar(); } catch (e) { avisar(e.message || String(e), "erro"); setOcupado(false); }
  };
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="button" className="bt bt-perigo" onClick={salvar} disabled={ocupado}>{ocupado ? "Um momento…" : botao}</button>
      </>
    }>
      <div className="pilha">{children}</div>
    </Janela>
  );
}

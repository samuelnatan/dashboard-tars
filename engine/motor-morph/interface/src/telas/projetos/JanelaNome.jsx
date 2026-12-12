// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";

export default function JanelaNome({ titulo, rotulo, inicial = "", botao = "Salvar", aoSalvar, aoFechar }) {
  const avisar = useAvisar();
  const [valor, setValor] = useState(inicial || "");
  const [ocupado, setOcupado] = useState(false);
  const vazio = !valor.trim();
  const salvar = async ev => {
    ev.preventDefault();
    if (vazio || ocupado) return;
    setOcupado(true);
    try { await aoSalvar(valor.trim()); } catch (e) { avisar(e.message || String(e), "erro"); setOcupado(false); }
  };
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="pj-form-nome" className="bt bt-principal" disabled={vazio || ocupado}>{ocupado ? "Salvando…" : botao}</button>
      </>
    }>
      <form id="pj-form-nome" onSubmit={salvar}>
        <label className="campo-bloco">
          <span className="texto-p">{rotulo}</span>
          <input className="campo" maxLength={120} value={valor} onChange={ev => setValor(ev.target.value)} autoComplete="off" />
        </label>
      </form>
    </Janela>
  );
}

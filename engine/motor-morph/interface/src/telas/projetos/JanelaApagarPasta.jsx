// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Folder, Trash2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";

// modo "so": só a pasta some e os vídeos ficam; modo "tudo": os vídeos vão para a Lixeira (escrever deletar)
export default function JanelaApagarPasta({ nome, modo, aoSalvar, aoFechar }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const tudo = modo === "tudo";
  const ok = !tudo || texto.trim().toLowerCase() === "deletar";
  const salvar = async ev => {
    ev.preventDefault();
    if (!ok || ocupado) return;
    setOcupado(true);
    try { await aoSalvar(texto); } catch (e) { avisar(e.message || String(e), "erro"); setOcupado(false); }
  };
  return (
    <Janela titulo={`Apagar a pasta “${nome}”?`} aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="pj-form-apagar" className={tudo ? "bt bt-perigo" : "bt"} disabled={!ok || ocupado} data-fn="barra_apagar_pasta">
          {tudo ? <Trash2 className="ico" /> : <Folder className="ico" />}
          {ocupado ? "Apagando…" : tudo ? "Apagar a pasta e os vídeos" : "Apagar só a pasta"}
        </button>
      </>
    }>
      <form id="pj-form-apagar" className="pilha" onSubmit={salvar}>
        {tudo ? (
          <>
            <p className="texto-2">Todos os vídeos desta pasta vão para a <strong>Lixeira do Windows</strong> (roteiro, voz, cenas, vídeo final e conversa).</p>
            <label className="campo-bloco">
              <span className="texto-p">Escreva <strong>deletar</strong> para confirmar</span>
              <input className="campo" type="text" autoComplete="off" placeholder="deletar" value={texto} onChange={ev => setTexto(ev.target.value)} />
            </label>
          </>
        ) : (
          <p className="texto-2">Os vídeos dela não são apagados: só ficam sem pasta.</p>
        )}
      </form>
    </Janela>
  );
}

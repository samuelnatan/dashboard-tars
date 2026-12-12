// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Trash2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";

export default function JanelaExcluir({ p, aoSalvar, aoFechar }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ok = texto.trim().toLowerCase() === "deletar";
  const salvar = async ev => {
    ev.preventDefault();
    if (!ok || ocupado) return;
    setOcupado(true);
    // o servidor confere o que foi escrito, como na tela atual
    try { await aoSalvar(texto); } catch (e) { avisar(e.message || String(e), "erro"); setOcupado(false); }
  };
  return (
    <Janela titulo="Excluir o vídeo (vai para a Lixeira)" aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="pj-form-excluir" className="bt bt-perigo" disabled={!ok || ocupado} data-fn="barra_excluir_video">
          <Trash2 className="ico" />{ocupado ? "Excluindo…" : "Excluir o vídeo"}
        </button>
      </>
    }>
      <form id="pj-form-excluir" className="pilha" onSubmit={salvar}>
        <p className="texto-2">“<strong>{p.titulo || p.nome}</strong>” vai para a <strong>Lixeira do Windows</strong> com tudo o que este projeto produziu: roteiro, voz, cenas, vídeo final e a conversa. Dá para recuperar pela Lixeira enquanto ela não for esvaziada.</p>
        <label className="campo-bloco">
          <span className="texto-p">Escreva <strong>deletar</strong> para confirmar</span>
          <input className="campo" type="text" autoComplete="off" placeholder="deletar" value={texto} onChange={ev => setTexto(ev.target.value)} />
        </label>
        <div className="fila em-breve" aria-disabled="true">
          <button type="button" className="bt bt-pequeno" disabled>Abrir a Lixeira do Windows</button>
          <span className="selo selo-breve">em breve</span>
        </div>
      </form>
    </Janela>
  );
}

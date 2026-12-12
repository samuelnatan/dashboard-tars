// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { RotateCcw, Save, Trash2 } from "lucide-react";
import { U } from "../../projeto.js";
import DoisToques from "./DoisToques.jsx";

// versões guardadas da linha do tempo: salvar, restaurar e apagar (as rotas /versoes da tela atual)
export default function AbaVersoes({ x }) {
  const { e, pedir, salvarVersao, avisar } = x;
  const [nome, setNome] = useState("");
  const [indo, setIndo] = useState(false);
  const versoes = (e.versoes || []).slice().reverse();
  const salvar = async ev => {
    ev.preventDefault();
    setIndo(true);
    try { await salvarVersao(nome.trim()); setNome(""); } finally { setIndo(false); }
  };
  const agir = async (v, o) => {
    const r = await pedir(`versoes/${U(v.id)}/${o}`, {});
    if (r) avisar(o === "restaurar" ? "Versão restaurada (dá para desfazer)." : "Versão apagada.");
  };
  return (
    <div className="props-corpo" data-fn="li_versoes">
      <form className="busca-frase" onSubmit={salvar}>
        <input className="campo campo-p" value={nome} onChange={ev => setNome(ev.target.value)} placeholder="nome da versão" aria-label="Nome da versão (pode deixar vazio)" />
        <button type="submit" className="bt bt-pequeno" disabled={indo}><Save className="ico ico-p" />Salvar versão (Ctrl+S)</button>
      </form>
      <p className="texto-p">Também guarda uma versão automática a cada 5 min de edição (sem repetir igual). Restaurar dá para desfazer.</p>
      {versoes.length ? (
        <div className="linhas">
          {versoes.map(v => (
            <div key={v.id} className="linha lt-versao">
              <div className="linha-texto">
                <div className="linha-titulo">{v.nome}</div>
                <div className="linha-meta">{[v.quando, v.manual ? "manual" : "automática", !v.legivel && "de um MOTOR MORPH mais novo"].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="linha-fim">
                <DoisToques className="bt bt-fantasma bt-pequeno" sim="Sim, restaurar" pergunta="O projeto inteiro volta a ela." disabled={!v.legivel}
                  title={v.legivel ? "Restaurar esta versão" : "Gravada por um MOTOR MORPH mais novo"} aoConfirmar={() => agir(v, "restaurar")}>
                  <RotateCcw className="ico ico-p" />Restaurar
                </DoisToques>
                <DoisToques className="bt bt-fantasma bt-icone bt-pequeno" sim="Sim, apagar" aria-label={`Apagar a versão ${v.nome}`} title="Apagar esta versão"
                  aoConfirmar={() => agir(v, "apagar")}>
                  <Trash2 className="ico ico-p" />
                </DoisToques>
              </div>
            </div>
          ))}
        </div>
      ) : <p className="texto-p">Nenhuma versão ainda.</p>}
    </div>
  );
}

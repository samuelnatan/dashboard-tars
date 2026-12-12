// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { nameIsValid } from "./nucleo.js";
import { erroDe } from "./acoes.js";
import { caminhoLivre } from "./utilNotas.js";

// criar pasta no canal, com as regras do Oráculo antigo (formHandlers.folder)
export default function NovaPasta({ canal, anexos, gravar, recarregar, aoCriada, aoFechar }) {
  const avisar = useAvisar();
  const idForm = useId();
  const [nome, setNome] = useState("");
  const [dentro, setDentro] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const enviar = async ev => {
    ev.preventDefault();
    if (salvando) return;
    const n = nome.trim();
    if (!n) return setErro("Informe o nome da pasta.");
    if (!nameIsValid(n)) return setErro("Use um nome de pasta válido, sem barras ou caracteres reservados.");
    const caminho = dentro ? dentro + "/" + n : n;
    try { caminhoLivre(canal, anexos, caminho); } catch (e) { return setErro(e.message); }
    setErro("");
    setSalvando(true);
    try {
      await gravar(atual => {
        caminhoLivre(atual, anexos, caminho);
        return { ...atual, folders: [...atual.folders, caminho] };
      });
      avisar("Pasta criada.");
      aoCriada(caminho);
      aoFechar();
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
      setSalvando(false);
    }
  };

  return (
    <Janela titulo="Nova pasta" aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form={idForm} className="bt bt-principal" disabled={salvando}>{salvando ? "Criando…" : "Criar pasta"}</button>
      </>}>
      <form id={idForm} className="oc-form" onSubmit={enviar} noValidate>
        <label className="oc-campo">
          <span>Nome da pasta</span>
          <input className="campo" value={nome} maxLength={96} placeholder="Ex. Roteiros" onChange={ev => setNome(ev.target.value)} />
        </label>
        <label className="oc-campo">
          <span>Dentro de</span>
          <select className="campo" value={dentro} onChange={ev => setDentro(ev.target.value)}>
            <option value="">Raiz do canal</option>
            {canal.folders.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        {erro && <p className="oc-erro-form" role="alert">{erro}</p>}
      </form>
    </Janela>
  );
}

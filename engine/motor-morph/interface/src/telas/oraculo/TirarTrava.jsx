// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Lock } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { decryptAccounts, deriveKey } from "./nucleo.js";
import { erroDe } from "./acoes.js";

// logins sem trava: o cofre antigo abre uma última vez e vira a lista do canal, como removeOldLock
export default function TirarTrava({ registro, gravar, recarregar, aoTirada }) {
  const avisar = useAvisar();
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);

  const enviar = async ev => {
    ev.preventDefault();
    if (abrindo) return;
    if (!senha) return setErro("Digite a senha mestra antiga.");
    setErro("");
    setAbrindo(true);
    let logins;
    try {
      logins = await decryptAccounts(await deriveKey(senha, registro.salt), registro);
    } catch (e) {
      setSenha("");
      setErro(erroDe(e));
      setAbrindo(false);
      return;
    }
    setSenha("");
    try {
      await gravar(atual => ({ ...atual, logins }));
      avisar("Trava tirada. Os logins agora abrem direto.");
      aoTirada();
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
      setAbrindo(false);
    }
  };

  return (
    <form className="on-trava" onSubmit={enviar} noValidate>
      <div className="on-trava-cab"><Lock className="ico ico-p" aria-hidden="true" /><h3>Tirar a trava antiga</h3></div>
      <p className="texto-p">
        Este canal tem logins guardados com a senha mestra antiga. Digite essa senha uma última vez; depois os logins abrem direto, sem trava.
      </p>
      <label className="oc-campo">
        <span>Senha mestra antiga</span>
        <input className="campo" type="password" autoComplete="off" value={senha} onChange={ev => setSenha(ev.target.value)} />
      </label>
      {erro && <p className="oc-erro-form" role="alert">{erro}</p>}
      <button type="submit" className="bt bt-principal bt-pequeno" data-fn="oraculo_tirar_trava" disabled={abrindo}>
        {abrindo ? "Abrindo… (leva alguns segundos)" : "Tirar a trava"}
      </button>
    </form>
  );
}

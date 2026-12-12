// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { erroDe } from "./acoes.js";
import { trocar } from "./utilNotas.js";

const vazio = { service: "", email: "", username: "", password: "", notes: "" };

// adicionar ou editar um login do canal (formHandlers.account do antigo); a senha só aparece no Mostrar
export default function EditorLogin({ conta, gravar, recarregar, aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const idForm = useId();
  const idSenha = useId();
  const [campos, setCampos] = useState(() => Object.fromEntries(Object.keys(vazio).map(k => [k, (conta && conta[k]) || ""])));
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = k => ev => setCampos(c => ({ ...c, [k]: ev.target.value }));

  const enviar = async ev => {
    ev.preventDefault();
    if (salvando) return;
    const service = campos.service.trim();
    if (!service) return setErro("Informe o serviço.");
    const nova = {
      id: (conta && conta.id) || crypto.randomUUID(), service,
      email: campos.email.trim(), username: campos.username.trim(), password: campos.password, notes: campos.notes,
    };
    setErro("");
    setSalvando(true);
    try {
      await gravar(atual => ({ ...atual, logins: trocar(atual.logins || [], nova) }));
      aoSalvo(nova.id);
      avisar("Login salvo.");
      aoFechar();
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
      setSalvando(false);
    }
  };

  return (
    <Janela titulo={conta ? "Editar login" : "Adicionar login"} aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form={idForm} className="bt bt-principal" disabled={salvando}>{salvando ? "Salvando…" : "Salvar login"}</button>
      </>}>
      <form id={idForm} className="oc-form" onSubmit={enviar} noValidate>
        <label className="oc-campo">
          <span>Serviço</span>
          <input className="campo" value={campos.service} maxLength={80} placeholder="Ex. Painel do canal" onChange={mudar("service")} />
        </label>
        <div className="oc-campos-2">
          <label className="oc-campo">
            <span>E-mail</span>
            <input className="campo" type="email" value={campos.email} maxLength={240} autoComplete="off" placeholder="Ex. canal@exemplo.com" onChange={mudar("email")} />
          </label>
          <label className="oc-campo">
            <span>Usuário</span>
            <input className="campo" value={campos.username} maxLength={240} autoComplete="off" placeholder="Ex. @nomedocanal" onChange={mudar("username")} />
          </label>
        </div>
        <div className="oc-campo">
          <label htmlFor={idSenha}>Senha</label>
          <div className="on-senha-campo">
            <input id={idSenha} className="campo" type={ver ? "text" : "password"} autoComplete="off" value={campos.password} onChange={mudar("password")} />
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-pressed={ver}
              aria-label={ver ? "Esconder a senha" : "Mostrar a senha"} title={ver ? "Esconder a senha" : "Mostrar a senha"} onClick={() => setVer(v => !v)}>
              {ver ? <EyeOff className="ico ico-p" /> : <Eye className="ico ico-p" />}
            </button>
          </div>
        </div>
        <label className="oc-campo">
          <span>Observações</span>
          <textarea className="campo" rows={3} value={campos.notes} onChange={mudar("notes")} />
        </label>
        {erro && <p className="oc-erro-form" role="alert">{erro}</p>}
      </form>
    </Janela>
  );
}

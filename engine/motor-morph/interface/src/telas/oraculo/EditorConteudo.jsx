// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import ApagarDuplo from "./ApagarDuplo.jsx";
import { FORMATS, STATUSES } from "./nucleo.js";
import { apagarConteudo, erroDe, trocarItem } from "./acoes.js";

// criar ou editar conteúdo, com as mesmas regras do Oráculo antigo (formHandlers.post); mudar a data reagenda pelo teclado
export default function EditorConteudo({ oraculo, conteudo, canalId = "", dataInicial = "", aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const idForm = useId();
  const editando = Boolean(conteudo);
  const [c, setC] = useState(() => ({
    canal: canalId || (oraculo.canal && oraculo.canal.id) || (oraculo.canais[0] && oraculo.canais[0].id) || "",
    title: conteudo ? conteudo.title || "" : "",
    date: conteudo ? conteudo.date || "" : dataInicial,
    time: conteudo ? conteudo.time || "" : "",
    format: conteudo && conteudo.format ? conteudo.format : FORMATS[0],
    status: conteudo && conteudo.status ? conteudo.status : "draft",
    description: conteudo ? conteudo.description || "" : "",
  }));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = campo => ev => { const v = ev.target.value; setC(x => ({ ...x, [campo]: v })); };
  const dono = oraculo.canais.find(x => x.id === c.canal);
  const formatos = FORMATS.includes(c.format) ? FORMATS : [...FORMATS, c.format];

  const enviar = async ev => {
    ev.preventDefault();
    if (salvando) return;
    setErro("");
    const titulo = c.title.trim();
    if (!c.date && c.status === "scheduled") return setErro("Informe a data prevista para agendar este conteúdo.");
    if (!titulo) return setErro("Informe o título do conteúdo.");
    if (!dono) return setErro("Escolha o canal deste conteúdo.");
    const post = {
      ...(conteudo || {}), id: conteudo ? conteudo.id : crypto.randomUUID(), title: titulo,
      date: c.date, time: c.date ? c.time : "", format: c.format, status: c.status, description: c.description,
    };
    setSalvando(true);
    try {
      await oraculo.salvar({ ...dono, posts: trocarItem(dono.posts || [], post) });
      avisar(editando ? "Conteúdo atualizado." : "Conteúdo criado.");
      if (aoSalvo) aoSalvo(post);
      aoFechar();
    } catch (e) {
      avisar(erroDe(e), "erro");
      oraculo.recarregar();
      setSalvando(false);
    }
  };

  const apagar = async () => {
    if (await apagarConteudo(oraculo, avisar, c.canal, conteudo.id)) aoFechar();
  };

  return (
    <Janela titulo={editando ? "Editar conteúdo" : "Novo conteúdo"} aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form={idForm} className="bt bt-principal" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
      </>}>
      <form id={idForm} className="oc-form" onSubmit={enviar} noValidate>
        {editando ? (
          <p className="texto-p oc-canal-fixo">Canal: <strong>{dono ? dono.name : "não encontrado"}</strong></p>
        ) : (
          <label className="oc-campo">
            <span>Canal</span>
            <select className="campo" value={c.canal} onChange={mudar("canal")}>
              {!c.canal && <option value="">Escolha o canal</option>}
              {oraculo.canais.map(x => <option key={x.id} value={x.id}>{x.name} · {x.platform}</option>)}
            </select>
          </label>
        )}
        <label className="oc-campo">
          <span>Título do conteúdo</span>
          <input className="campo" value={c.title} maxLength={160} onChange={mudar("title")} />
        </label>
        <div className="oc-campos-2">
          <label className="oc-campo">
            <span>Data prevista</span>
            <input className="campo" type="date" value={c.date} onChange={mudar("date")} />
          </label>
          <label className="oc-campo">
            <span>Horário</span>
            <input className="campo" type="time" value={c.time} onChange={mudar("time")} disabled={!c.date} title={c.date ? undefined : "Escolha a data antes do horário"} />
          </label>
          <label className="oc-campo">
            <span>Formato</span>
            <select className="campo" value={c.format} onChange={mudar("format")}>
              {formatos.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label className="oc-campo">
            <span>Status</span>
            <select className="campo" value={c.status} onChange={mudar("status")}>
              {Object.entries(STATUSES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        </div>
        <p className="texto-p">Sem data, o conteúdo fica como ideia. Para Agendado, a data é obrigatória.</p>
        <label className="oc-campo">
          <span>Descrição</span>
          <textarea className="campo" rows={4} value={c.description} placeholder="Ideia, roteiro ou link de referência" onChange={mudar("description")} />
        </label>
        {erro && <p className="oc-erro-form" role="alert">{erro}</p>}
        {editando && (
          <div>
            <ApagarDuplo data-fn="oraculo_apagar_conteudo" rotulo="Apagar conteúdo" aoApagar={apagar}
              pergunta={`Apagar o conteúdo “${conteudo.title}”? Isso não pode ser desfeito.`} />
          </div>
        )}
      </form>
    </Janela>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import ApagarCanal from "./ApagarCanal.jsx";
import { CHANNEL_STAGES, channelStage, newChannel, PLATFORMS } from "./nucleo.js";
import { CORES, corDe, erroDe } from "./acoes.js";

// criar ou editar canal, com as mesmas regras do Oráculo antigo (formHandlers.channel)
export default function EditorCanal({ oraculo, canal, aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const idForm = useId();
  const [nome, setNome] = useState(canal ? canal.name : "");
  const [plataforma, setPlataforma] = useState(canal ? canal.platform : "YouTube");
  const [etapa, setEtapa] = useState(canal ? channelStage(canal) : "organizing");
  const [cor, setCor] = useState(corDe(canal));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const plataformas = PLATFORMS.includes(plataforma) ? PLATFORMS : [...PLATFORMS, plataforma];

  const enviar = async ev => {
    ev.preventDefault();
    if (salvando) return;
    setErro("");
    const name = nome.trim();
    if (!name) return setErro("Informe o nome do canal.");
    if (!Object.hasOwn(CHANNEL_STAGES, etapa)) return setErro("Escolha um status para o canal.");
    if (oraculo.canais.some(c => c.id !== (canal && canal.id) && c.name.toLowerCase() === name.toLowerCase() && c.platform === plataforma)) {
      return setErro("Já existe um canal com esse nome nessa plataforma.");
    }
    const anterior = canal ? oraculo.canais.find(c => c.id === canal.id) : null;
    if (canal && !anterior) return setErro("O canal não foi encontrado.");
    setSalvando(true);
    try {
      const salvo = await oraculo.salvar({ ...(anterior || newChannel(name, plataforma, cor)), name, platform: plataforma, stage: etapa, color: cor });
      avisar(anterior ? "Canal atualizado." : "Canal criado.");
      if (aoSalvo) aoSalvo(salvo);
      aoFechar();
    } catch (e) {
      avisar(erroDe(e), "erro");
      oraculo.recarregar();
      setSalvando(false);
    }
  };

  return (
    <Janela titulo={canal ? "Editar canal" : "Novo canal"} aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form={idForm} className="bt bt-principal" disabled={salvando}>
          {salvando ? "Salvando…" : canal ? "Salvar canal" : "Criar canal"}
        </button>
      </>}>
      <form id={idForm} className="oc-form" onSubmit={enviar} noValidate>
        <label className="oc-campo">
          <span>Nome do canal</span>
          <input className="campo" value={nome} maxLength={65} placeholder="Ex. Diário Visual" onChange={ev => setNome(ev.target.value)} />
        </label>
        <div className="oc-campos-2">
          <label className="oc-campo">
            <span>Plataforma</span>
            <select className="campo" value={plataforma} onChange={ev => setPlataforma(ev.target.value)}>
              {plataformas.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="oc-campo">
            <span>Status do canal</span>
            <select className="campo" value={etapa} onChange={ev => setEtapa(ev.target.value)}>
              {Object.entries(CHANNEL_STAGES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className="oc-campo">
            <span>Cor do canal</span>
            <select className="campo" value={cor} onChange={ev => setCor(ev.target.value)}>
              {Object.entries(CORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        </div>
        <p className="texto-p">A cor marca os conteúdos deste canal no calendário de todos os canais.</p>
        {erro && <p className="oc-erro-form" role="alert">{erro}</p>}
        {canal && <div><ApagarCanal oraculo={oraculo} canal={canal} aoApagado={aoFechar} /></div>}
      </form>
    </Janela>
  );
}

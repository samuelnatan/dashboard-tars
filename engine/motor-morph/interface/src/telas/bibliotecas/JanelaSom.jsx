// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Plus, Upload } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { enviarSom } from "./dados.js";

export default function JanelaSom({ aoFechar, aoEnviado }) {
  const avisar = useAvisar();
  const entrada = useRef(null);
  const [arq, setArq] = useState(null);
  const [fonte, setFonte] = useState("");
  const [licenca, setLicenca] = useState("");
  const [sobre, setSobre] = useState(false);
  const [indo, setIndo] = useState(false);

  async function enviar() {
    if (!arq) { avisar("Escolha o arquivo do som.", "erro"); return; }
    setIndo(true);
    try {
      await enviarSom(arq, fonte, licenca);
      avisar(`"${arq.name}" entrou na sua biblioteca de sons.`);
      aoEnviado();
    } catch (e) {
      avisar(e.message || String(e), "erro");
      setIndo(false);
    }
  }

  return (
    <Janela titulo="Adicionar um som seu" aoFechar={aoFechar} pe={<>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={enviar} disabled={indo} data-fn="so_adicionar">
        <Plus className="ico" />{indo ? "Adicionando…" : "Adicionar à biblioteca"}
      </button>
    </>}>
      <p className="texto-2 sn-intro">O som vai para a aba Sons seus. WAV, MP3, OGG, FLAC ou M4A, até 15 MB. Sem fonte e licença o som não entra no vídeo.</p>
      <div className={sobre ? "sn-soltar sobre" : "sn-soltar"}
        onDragOver={ev => { ev.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
        onDrop={ev => { ev.preventDefault(); setSobre(false); if (ev.dataTransfer.files[0]) setArq(ev.dataTransfer.files[0]); }}>
        <span className="vazio-ico"><Upload className="ico" /></span>
        <div className="sn-soltar-texto">
          <strong title={arq ? arq.name : undefined}>{arq ? arq.name : "Arraste o arquivo para cá"}</strong>
          <span className="texto-p">WAV, MP3, OGG, FLAC ou M4A</span>
        </div>
        <button type="button" className="bt bt-pequeno" onClick={() => entrada.current && entrada.current.click()}>Escolher arquivo</button>
      </div>
      <div className="sn-campos">
        <label className="sn-campo-bloco sn-largo"><span className="rotulo">Fonte · de onde veio</span>
          <input type="text" className="campo" maxLength={200} value={fonte} onChange={ev => setFonte(ev.target.value)} placeholder="ex.: gravei eu mesmo, ou o site de onde veio" />
        </label>
        <label className="sn-campo-bloco sn-largo"><span className="rotulo">Licença</span>
          <input type="text" className="campo" maxLength={120} value={licenca} onChange={ev => setLicenca(ev.target.value)} placeholder="ex.: própria, CC0, CC BY 4.0" />
        </label>
      </div>
      <fieldset className="sn-breve" disabled aria-disabled="true">
        <legend className="rotulo">Mais detalhes <span className="selo selo-breve">em breve</span></legend>
        <div className="sn-campos">
          <label className="sn-campo-bloco"><span className="rotulo">Nome</span><input type="text" className="campo" placeholder="ex.: Porta rangendo" /></label>
          <label className="sn-campo-bloco"><span className="rotulo">Tipo</span><select className="campo"><option>Efeito</option><option>Música</option><option>Ambiente</option></select></label>
          <label className="sn-campo-bloco"><span className="rotulo">Clima</span><select className="campo"><option>Escolher o clima</option></select></label>
          <label className="sn-campo-bloco"><span className="rotulo">Crédito ao autor</span><input type="text" className="campo" placeholder="opcional" /></label>
        </div>
      </fieldset>
      <input ref={entrada} type="file" accept=".wav,.mp3,.ogg,.flac,.m4a" hidden aria-label="Arquivo do som"
        onChange={ev => { if (ev.target.files[0]) setArq(ev.target.files[0]); ev.target.value = ""; }} />
    </Janela>
  );
}

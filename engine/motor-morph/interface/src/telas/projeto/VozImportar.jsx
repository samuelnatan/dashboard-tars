// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";

// janela de importar a narração: escolhe o arquivo e confirma em dois toques (usa a placa para acertar o volume)
export default function VozImportar({ ocupado, aoFechar, aoEnviar }) {
  const [arq, setArq] = useState(null);
  const [certo, setCerto] = useState(false);
  const pe = certo ? (
    <>
      <button type="button" className="bt bt-fantasma" onClick={() => setCerto(false)} disabled={ocupado}>Não</button>
      <button type="button" className="bt bt-principal" onClick={() => aoEnviar(arq)} disabled={ocupado}>{ocupado ? "Enviando…" : "Sim, usar este áudio"}</button>
    </>
  ) : (
    <>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={() => setCerto(true)} disabled={!arq}>Usar este áudio</button>
    </>
  );
  return (
    <Janela titulo="Importar narração pronta" aoFechar={aoFechar} pe={pe}>
      <p className="voz-nota">Mande o áudio da narração (.wav, .mp3, .flac, .ogg, .m4a ou .aac, até 500 MB). Ele entra no lugar da voz do MOTOR MORPH.</p>
      <label className="voz-campo">
        <span className="rotulo">Arquivo de áudio da narração</span>
        <input type="file" className="campo" accept=".wav,.mp3,.flac,.ogg,.m4a,.aac,audio/*" disabled={ocupado}
          onChange={ev => { setArq(ev.target.files[0] || null); setCerto(false); }} />
      </label>
      {!arq && <p className="texto-p">Escolha o arquivo de áudio.</p>}
      {certo && <p className="voz-aviso" role="status">Usar este áudio como narração? O volume é acertado na placa de vídeo por alguns minutos.</p>}
    </Janela>
  );
}

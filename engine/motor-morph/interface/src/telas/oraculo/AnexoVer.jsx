// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Download, Folder } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { enderecoAnexo } from "./dados.js";
import { isImage } from "./nucleo.js";
import { tamanho } from "./utilNotas.js";

// anexo aberto numa janela: imagem aparece; outro arquivo fica só para baixar
export default function AnexoVer({ anexo, aoFechar }) {
  const imagem = isImage(anexo.path);
  return (
    <Janela titulo={anexo.name} aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>
        <a className="bt bt-principal" href={enderecoAnexo(anexo)} download={anexo.name}>
          <Download className="ico ico-p" aria-hidden="true" />Baixar anexo
        </a>
      </>}>
      <p className="texto-p on-caminho">
        <Folder className="ico ico-p" aria-hidden="true" /><span>{anexo.path}</span>
        {anexo.bytes ? <span>· {tamanho(anexo.bytes)}</span> : null}
      </p>
      {imagem
        ? <img className="on-anexo-img" src={enderecoAnexo(anexo)} alt={anexo.name} />
        : <p className="texto-2">O arquivo está disponível para baixar.</p>}
    </Janela>
  );
}

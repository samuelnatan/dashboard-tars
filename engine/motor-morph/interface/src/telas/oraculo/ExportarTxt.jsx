// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Download } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { toTxt } from "./nucleo.js";
import { baixar } from "./utilNotas.js";

// o TXT sai com as senhas em texto aberto: só baixa depois de a pessoa ler o aviso e confirmar
export default function ExportarTxt({ canal, aoFechar }) {
  const baixarTxt = () => {
    const nome = "logins-" + canal.name.replace(/[^\p{L}\p{N}-]+/gu, "-").toLowerCase() + ".txt";
    baixar(toTxt(canal.logins || []), "text/plain;charset=utf-8", nome);
    aoFechar();
  };
  return (
    <Janela titulo="Exportar logins" aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="button" className="bt bt-principal" onClick={baixarTxt}>
          <Download className="ico ico-p" aria-hidden="true" />Baixar TXT
        </button>
      </>}>
      <div className="on-prosa">
        <p>O TXT inclui as senhas em texto aberto: quem abrir o arquivo vê tudo.</p>
        <p>Guarde o arquivo num lugar seguro e apague quando terminar de usar.</p>
      </div>
    </Janela>
  );
}

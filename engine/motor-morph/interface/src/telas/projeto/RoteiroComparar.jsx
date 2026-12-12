// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Undo2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { fmt } from "./comum.js";
import { juntar, mudancas } from "./dadosRoteiro.js";

// a versão salva no servidor ao lado da versão em edição, só os blocos que mudaram
export default function RoteiroComparar({ salvos, blocos, aoFechar, aoVoltar }) {
  const lista = mudancas(salvos, blocos);
  const dif = juntar(blocos).length - juntar(salvos).length;
  const nota = `${lista.length === 1 ? "Mudou 1 bloco" : `Mudaram ${lista.length} blocos`}. ${dif === 0 ? "O tamanho ficou igual."
    : `A versão em edição ficou ${fmt(Math.abs(dif))} caracteres mais ${dif < 0 ? "curta" : "longa"}.`}`;
  const pe = (
    <>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>
      <button type="button" className="bt" onClick={aoVoltar}><Undo2 className="ico ico-p" />Voltar para a versão salva</button>
    </>
  );
  return (
    <Janela titulo="Comparar alterações" aoFechar={aoFechar} pe={pe}>
      <p className="texto-p rt-espaco">Versão salva comparada com a versão em edição. Voltar dá para desfazer.</p>
      <div className="pilha">
        {lista.map(i => (
          <div key={i}>
            <p className="texto-p rt-espaco">{i ? `Bloco ${i}` : "Gancho"}</p>
            <div className="comparar">
              <div className="versao"><div className="versao-cab"><strong>Salva</strong></div><p>{salvos[i] || "(não existia)"}</p></div>
              <div className="versao atual"><div className="versao-cab"><strong>Em edição</strong></div><p>{String(blocos[i] || "").trim() || "(apagado)"}</p></div>
            </div>
          </div>
        ))}
      </div>
      <p className="texto-p comparar-nota" role="status">{nota}</p>
    </Janela>
  );
}

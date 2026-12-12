// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useAvisar } from "../../casco/avisos.jsx";
import ApagarDuplo from "./ApagarDuplo.jsx";
import { erroDe } from "./acoes.js";

// o servidor manda os conteúdos, as notas, os prints e os logins do canal para a Lixeira do Windows
export default function ApagarCanal({ oraculo, canal, pequeno = true, aoApagado }) {
  const avisar = useAvisar();
  const apagar = async () => {
    try {
      await oraculo.apagar(canal.id);
      avisar("Canal apagado.");
      if (aoApagado) aoApagado();
    } catch (e) {
      avisar(erroDe(e), "erro");
      oraculo.recarregar();
    }
  };
  return (
    <ApagarDuplo data-fn="oraculo_apagar_canal" pequeno={pequeno} rotulo="Apagar canal" aoApagar={apagar}
      pergunta={`Apagar o canal “${canal.name}”? Os conteúdos, as notas, os prints e os logins dele vão para a Lixeira do Windows.`} />
  );
}

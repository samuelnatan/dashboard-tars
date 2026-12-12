// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink, TriangleAlert } from "lucide-react";

// voz e tempos da legenda pelo Gemini, com a chave grátis do Google AI Studio (11/12/2026). Termos do plano grátis lidos
// em aistudio.google.com/docs/terms e /docs/pricing: o Google usa o que recebe para melhorar os produtos dele; 18 anos ou mais.
const LINKS = [
  ["Criar a chave grátis", "https://aistudio.google.com/apikey"],
  ["Ver o limite da sua conta", "https://aistudio.google.com/rate-limit"],
];

export default function AvisoGemini() {
  return (
    <div className="aviso-google" role="note">
      <TriangleAlert className="ico" aria-hidden="true" />
      <div>
        <p><strong>Voz do Gemini: a voz grátis do Google.</strong> A chave do Google AI Studio é grátis, sem projeto no Google Cloud, e serve para a voz e para os tempos da legenda.</p>
        <ul>
          <li>No plano grátis, o Google usa o texto do roteiro e o áudio enviados para melhorar os produtos dele, e pessoas podem revisar. Não mande o que você não quer que o Google leia.</li>
          <li>A cota grátis é pequena e o Google muda sem avisar: o limite da sua conta aparece no AI Studio. Quando ela acaba, a produção para com um aviso e volta no dia seguinte.</li>
          <li>O Google exige 18 anos ou mais.</li>
        </ul>
        <div className="fila">
          {LINKS.map(([t, u]) => <a key={u} className="bt bt-pequeno" href={u} target="_blank" rel="noopener noreferrer">{t}<ExternalLink className="ico ico-p" /></a>)}
        </div>
      </div>
    </div>
  );
}

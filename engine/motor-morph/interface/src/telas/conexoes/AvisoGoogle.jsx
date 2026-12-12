// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink, TriangleAlert } from "lucide-react";

// voz do Google: serviço pago do Google Cloud, na conta da pessoa. O cartão aparece quando ela escolhe o Google (Conexões,
// janela da chave e etapa Voz): cobrança e cota são dela, por conta e risco dela (pedido de 04/12/2026).
// Preços da página oficial em 04/12/2026 (cloud.google.com/text-to-speech/pricing); o link manda conferir a tabela de hoje.
const LINKS = [
  ["1. Ativar o faturamento", "https://console.cloud.google.com/billing"],
  ["2. Ativar a API Text-to-Speech", "https://console.cloud.google.com/apis/library/texttospeech.googleapis.com"],
  ["3. Criar a chave de API", "https://console.cloud.google.com/apis/credentials"],
  ["Preços e cota grátis", "https://cloud.google.com/text-to-speech/pricing"],
];
// US$ por milhão de caracteres depois da cota grátis do mês, por família (a Chirp HD não está na tabela de 04/12/2026)
export const PRECO_GOOGLE = { "Chirp 3 HD": 30, Studio: 160, Neural2: 16, WaveNet: 4, Standard: 4 };

export default function AvisoGoogle() {
  return (
    <div className="aviso-google" role="note">
      <TriangleAlert className="ico" aria-hidden="true" />
      <div>
        <p><strong>Voz do Google: por sua conta e risco.</strong> É um serviço pago do Google Cloud, cobrado na sua conta do Google Cloud. O MOTOR MORPH não paga nem controla essa conta.</p>
        <ul>
          <li>Para usar, o Google pede a cobrança (faturamento) ativa, com um cartão, no seu projeto do Google Cloud (não é o projeto de vídeo do MOTOR MORPH).</li>
          <li>Todo mês o Google dá uma cota grátis de caracteres, e cada família de voz tem a sua. Passou dela, ele cobra sozinho no seu cartão. Na tabela de dezembro de 2026: Standard e WaveNet, 4 milhões grátis e depois US$ 4 por milhão; Neural2, 1 milhão e depois US$ 16; Chirp 3 HD, 1 milhão e depois US$ 30; Studio, 1 milhão e depois US$ 160. Confira a tabela de hoje em Preços e cota grátis.</li>
          <li>Cada caractere do roteiro conta: um roteiro de 5.000 caracteres gasta 5.000. A prévia também conta, e narrar de novo gasta de novo (nos roteiros longos, os trechos que não mudaram são reaproveitados).</li>
          <li>Ao criar a chave, em Restrições de API, deixe só a Cloud Text-to-Speech API.</li>
        </ul>
        <div className="fila">
          {LINKS.map(([t, u]) => <a key={u} className="bt bt-pequeno" href={u} target="_blank" rel="noopener noreferrer">{t}<ExternalLink className="ico ico-p" /></a>)}
        </div>
      </div>
    </div>
  );
}

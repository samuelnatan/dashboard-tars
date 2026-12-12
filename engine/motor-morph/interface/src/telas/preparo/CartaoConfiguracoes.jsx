// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { BookOpenCheck } from "lucide-react";
import { hrefDe } from "../../rota.js";

// Cartão do Início: ler as configurações antes do primeiro vídeo evita a sensação de que nada se conecta e os erros
// de serviço sem chave. Fica no Início até a pessoa clicar em "Já li".
const CHAVE = "motor_morph.faixa.leia_config";
const jaLeu = () => { try { return localStorage.getItem(CHAVE) === "fechada"; } catch { return false; } };

export default function CartaoConfiguracoes() {
  const [lido, setLido] = useState(jaLeu);
  if (lido) return null;
  const fechar = () => {
    setLido(true);
    try { localStorage.setItem(CHAVE, "fechada"); } catch { /* sem armazenamento: volta na próxima abertura */ }
  };
  return (
    <section className="aviso-movimento leia-config" aria-label="IMPORTANTE: leia as configurações" data-fn="inicio_cartao_leia_config">
      <BookOpenCheck className="ico ico-p" aria-hidden="true" />
      <span><strong>IMPORTANTE: leia as configurações.</strong> Antes do primeiro vídeo, confira a máquina, a IA de texto, a voz,
        as chaves e as pastas. Assim você não se sente perdido e evita erros no meio da produção.</span>
      <div className="leia-config-links">
        <a className="bt bt-pequeno bt-principal" href={hrefDe("/guia?cap=cap-antes")}>Ler o passo a passo</a>
        <a className="bt bt-pequeno" href={hrefDe("/ajustes?secao=sistema")}>Ajustes</a>
        <a className="bt bt-pequeno" href={hrefDe("/inteligencia")}>IA de texto</a>
        <a className="bt bt-pequeno" href={hrefDe("/voz")}>Vozes</a>
        <a className="bt bt-pequeno" href={hrefDe("/conexoes")}>Conexões</a>
        <button type="button" className="bt bt-pequeno bt-fantasma" onClick={fechar}>Já li</button>
      </div>
    </section>
  );
}

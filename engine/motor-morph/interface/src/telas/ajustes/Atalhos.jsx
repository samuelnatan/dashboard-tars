// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Coffee, Info, Layers, Link2, Mic, Smartphone, Sparkles, VenetianMask } from "lucide-react";
import { Breve, Cab, Chave, Entra, Opcao } from "./pecas.jsx";

const ATALHOS = [
  [Layers, "Bibliotecas de motion", "Estilos, sons e músicas.", ""],
  [VenetianMask, "Mímico", "Copia o estilo de um vídeo, nunca o texto.", "função paga"],
  [Mic, "Vozes", "Estúdio do motor de voz do MOTOR MORPH.", ""],
  [Link2, "Conexões", "Contas, chaves e fontes de imagem.", ""],
  [Sparkles, "Inteligência", "IA de texto e quem faz cada função.", ""],
  [Smartphone, "Estúdio de Shorts", "Shorts do zero, cortes e personagens.", "função paga"],
  [Coffee, "Marlene", "Página com a descrição e o botão Acessar, que abre o site dela numa aba nova.", "parceria"],
];

export default function Atalhos() {
  return (
    <>
      <Cab id="aj-t-atalhos" titulo="Atalhos de estúdio" desc="Escolha quais estúdios aparecem como atalho no painel." />
      <Entra i={0} className="cartao">
        <div className="cartao-cab">
          <span className="rotulo">Atalhos no painel</span>
          <Breve />
        </div>
        <div className="em-breve" aria-disabled="true">
          {ATALHOS.map(([Ico, nome, desc, selo], n) => (
            <Opcao key={nome} ico={Ico} para={"aj-at-" + n} desc={desc}
              titulo={<>{nome}{selo && <span className="selo">{selo}</span>}</>}>
              <Chave id={"aj-at-" + n} disabled />
            </Opcao>
          ))}
        </div>
      </Entra>
      <div className="pilha aj-avisos">
        <p className="aj-aviso"><Info className="ico ico-p" aria-hidden="true" /><span>Desligar só esconde o atalho. Nada é apagado.</span></p>
        <p className="aj-aviso"><Info className="ico ico-p" aria-hidden="true" /><span>Para achar qualquer tela, projeto, estilo ou voz: <kbd className="aj-kbd">Ctrl K</kbd></span></p>
      </div>
    </>
  );
}

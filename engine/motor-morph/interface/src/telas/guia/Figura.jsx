// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// desenhos de degradê do protótipo: ilustram o capítulo, não são capturas do programa
const ONDA = [20, 45, 70, 40, 85, 60, 30, 55, 90, 65, 35, 50, 80, 45, 25, 60, 75, 40, 55, 20];
const PECA = { width: "30%", height: 40, borderRadius: 6 };

const DESENHO = {
  inicio: (
    <div className="mini-169 tom-roxo gu-grande">
      <span className="gu-esboco"><span className="gu-e-titulo" /><span className="gu-e-caixa" /><span className="gu-e-chips"><i /><i /><i /><i /></span></span>
      <span className="mini-rotulo">Início · “Que vídeo você quer?”</span>
    </div>
  ),
  roteiro: (
    <div className="gu-figs-2">
      <div className="mini-169 tom-ambar">
        <span className="gu-esboco">
          <span className="gu-e-linha" style={{ width: "80%" }} /><span className="gu-e-linha" style={{ width: "92%" }} />
          <span className="gu-e-linha" style={{ width: "64%" }} /><span className="gu-e-linha" style={{ width: "86%" }} />
        </span>
        <span className="mini-rotulo">Blocos do roteiro</span>
      </div>
      <div className="mini-169 tom-noite">
        <span className="gu-esboco"><span className="gu-e-chips"><i style={PECA} /><i style={PECA} /><i style={PECA} /></span></span>
        <span className="mini-rotulo">Quem narra</span>
      </div>
    </div>
  ),
  linha: (
    <div className="mini-169 tom-noite gu-grande">
      <span className="gu-esboco">
        <span className="gu-e-caixa" />
        <span className="gu-e-linha" style={{ height: 10, width: "72%" }} />
        <span className="gu-e-linha" style={{ height: 10, width: "94%", background: "rgba(203,163,255,.3)" }} />
        <span className="gu-e-linha" style={{ height: 10, width: "58%", background: "rgba(255,202,133,.3)" }} />
      </span>
      <span className="mini-rotulo">Prévia e trilhas</span>
    </div>
  ),
  shorts: (
    <div className="gu-figs-916">
      <div className="mini-916 tom-roxo"><span className="mini-rotulo">Do zero</span></div>
      <div className="mini-916 tom-coral"><span className="mini-rotulo">Cortes</span></div>
      <div className="mini-916 tom-noite"><span className="mini-rotulo">Personagem</span></div>
      <div className="mini-916 tom-ambar"><span className="mini-rotulo">Blocos 3D</span></div>
    </div>
  ),
  vozes: (
    <div className="mini-169 tom-roxo gu-grande">
      <span className="gu-onda" aria-hidden="true">{ONDA.map((h, i) => <i key={i} style={{ "--h": h + "%" }} />)}</span>
      <span className="mini-rotulo">Ouvir uma frase antes</span>
    </div>
  ),
  oraculo: (
    <div className="mini-169 tom-noite gu-grande">
      <span className="gu-esboco">
        <span className="gu-e-titulo" style={{ background: "rgba(203,163,255,.35)" }} />
        <span className="gu-e-linha" style={{ width: "90%" }} /><span className="gu-e-linha" style={{ width: "76%" }} />
        <span className="gu-e-linha" style={{ width: "84%" }} /><span className="gu-e-caixa" />
      </span>
      <span className="mini-rotulo">Ficha do canal · Agenda</span>
    </div>
  ),
};

export default function Figura({ tipo, legenda }) {
  return (
    <figure className="gu-figura">
      {DESENHO[tipo]}
      <figcaption>{legenda} <span className="selo selo-breve">ilustração · imagem real em breve</span></figcaption>
    </figure>
  );
}

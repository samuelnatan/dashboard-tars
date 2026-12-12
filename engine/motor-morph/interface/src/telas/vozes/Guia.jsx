// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import Cabeca from "./Cabeca.jsx";
import { useMovimento } from "./comum.js";

const CARTOES = [
  ["Gerar", <>Cole o texto, escolha a voz e clique em <b>Gerar a narração</b>. Texto longo é dividido em blocos de 220 caracteres; se o PC cair, gerar de novo continua do bloco onde parou. <b>Ouvir uma frase antes</b> testa só a primeira frase.</>],
  ["Clonar, criar por descrição ou automática", <><b>Clonar</b> copia uma voz da Biblioteca ou de um áudio seu (10 a 30 s, fala limpa). <b>Criar por descrição</b> inventa uma voz pelo que você escrever (ex.: voz feminina, adulta, calma). <b>Automática</b> deixa o motor escolher.</>],
  ["Pausas e revisão", <>As pausas mudam o respiro entre orações, frases e parágrafos. Com a revisão ligada, o Whisper ouve cada bloco na placa e refaz sozinho o que sair errado (até 2 vezes).</>],
  ["Histórico e blocos", <>Toda geração desta tela fica no <b>Histórico</b>. Em <b>Blocos</b> você ouve um por um, marca os ruins e clica em <b>Refazer os marcados</b>: só eles são gerados de novo e o áudio é remontado.</>],
  ["Biblioteca", <>Procure, ouça e marque favoritas (★). <b>Importar pacote .zip</b> traz áudios com um .txt do que é falado ao lado de cada um; <b>Importar banco de vozes</b> faz o mesmo com uma pasta do seu computador. Nada entra sem você ver a lista e confirmar a autorização.</>],
  ["Ajustes do motor", <>Passos (mais = mais limpo e mais lento), velocidade, guia, volume alvo e emendas entre blocos. <b>Restaurar o padrão de fábrica</b> volta tudo. O motor roda só na placa de vídeo e sai dela sozinho depois de 10 min parado.</>],
];

export default function Guia() {
  const m = useMovimento();
  return (
    <div className="vozes">
      <Cabeca aba="guia" subtitulo="Como funciona cada parte das Vozes." />
      <div className="guia-grade" data-fn="vz_guia">
        {CARTOES.map(([titulo, texto], i) => (
          <motion.section key={titulo} className="cartao" aria-label={titulo} {...m.entra(i)}>
            <h2>{titulo}</h2>
            <p>{texto}</p>
          </motion.section>
        ))}
      </div>
    </div>
  );
}

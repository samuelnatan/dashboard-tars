// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useReducedMotionConfig } from "motion/react";

// as 9 etapas do vídeo longo, na ordem do protótipo aprovado
export const ETAPAS = ["Ideia", "Referência", "Roteiro", "Voz", "Direção", "Mídia", "Montagem", "Revisão", "Entrega"];

// o que a diretora vai contar no diário (sem horas nem números: o Turbo ainda não roda)
export const PASSOS_DIRETORA = [
  ["Lê o seu pedido", "Tema, tamanho e jeito do vídeo"],
  ["Escolhe o estilo", "O que combina com o assunto"],
  ["Pesquisa as fontes", "Anota os fatos e separa as datas"],
  ["Escreve o roteiro", ""],
  ["Confere o roteiro", "Corrige o que achar errado antes de seguir"],
  ["Narra com a voz escolhida", "Motor de voz do MOTOR MORPH"],
  ["Busca a mídia das cenas", "Busca primeiro, montagem depois · real, depois outros canais, depois gerada"],
  ["Monta as cenas", "Confere lugar, assunto e ritmo com a narração"],
  ["Trilha, efeitos e legendas", ""],
  ["Revisão automática", "Confere o vídeo com medidas e com a IA"],
  ["Miniatura (uma só, no fim)", ""],
  ["Lições deste vídeo", "Vê o que foi trocado ou refeito e propõe regras novas"],
  ["Vídeo pronto para você revisar", ""],
];

export const ABAS_TURBO = [
  { id: "producao", nome: "Produção", titulo: "Em produção", faixa: "a Motor MORPH planeja, constrói e confere o vídeo inteiro sozinha e conta aqui o que fez. Você só entra quando ela pede." },
  { id: "rotinas", nome: "Rotinas", titulo: "Rotinas", faixa: "passos de produção salvos para cada canal, que rodam sozinhos nos dias e horários que você escolher." },
  { id: "estilo", nome: "Criar estilo", titulo: "Criar estilo", faixa: "importa, conserta e confere um estilo novo de animação. É a saída “Copiar o visual” do Mímico." },
  { id: "personagens", nome: "Personagens 3D", titulo: "Personagens 3D", faixa: "cria e refina personagens para os motores 3D." },
  { id: "analise", nome: "Análise do canal", titulo: "Análise do canal", faixa: "números e ideias do seu canal dentro do MOTOR MORPH." },
];

export const PAGOS = [
  { id: "rotinas", titulo: "Rotinas do canal", curta: "Vídeos criados e agendados sozinhos.", longa: "Diga os dias e os horários. O MOTOR MORPH cria, narra e agenda os vídeos do seu canal sozinho.", turbo: true, ponte: "/turbo" },
  { id: "shorts", titulo: "Estúdio de Shorts", curta: "Vídeos 9:16 com memes e personagens.", longa: "Vídeos 9:16 com memes e personagens, num estúdio feito só para Shorts.", turbo: false },
  { id: "turbo", titulo: "Turbo", curta: "Mais rápido e mais caprichado.", longa: "Mais rápido e mais caprichado: a Motor MORPH planeja, constrói e confere o vídeo inteiro sozinha e só chama você quando precisa.", turbo: true, ponte: "/turbo" },
];

export const PASSOS_PA = [
  ["Sua máquina", "Memória e placa"],
  ["IA de texto", "Quem escreve"],
  ["Entrar pela comunidade", "Só na versão Pro"],
  ["Pasta dos projetos", "Onde guardar"],
];

export const FALAS = {
  1: "Oi! Que bom ter você aqui. Neste passo eu olho a sua máquina: memória, placa de vídeo e o motor de voz.",
  2: "Aqui eu testo quem escreve os roteiros. Dá para trocar depois na tela IA de texto.",
  3: "Se você é da comunidade, vai entrar aqui para liberar a versão Pro.",
  4: "Último passo: aqui você vai me dizer onde guardo os seus projetos.",
};

const CHAVE_FAIXA = "motor_morph.faixa.turbo-producao";
export function faixaAberta() {
  try { return localStorage.getItem(CHAVE_FAIXA) !== "fechada"; } catch { return true; }
}
export function guardarFaixa(aberta) {
  // sem armazenamento a faixa só não lembra a escolha
  try { localStorage.setItem(CHAVE_FAIXA, aberta ? "aberta" : "fechada"); } catch { /* nada */ }
}

export const useMenos = () => !!useReducedMotionConfig();

// entrada em cascata curta (0,04 s entre itens); quem pede menos movimento não vê animação
export function useEntrada() {
  const menos = useMenos();
  return i => (menos ? {} : {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, delay: Math.min(i, 15) * 0.04, ease: [0.2, 0.7, 0.2, 1] },
  });
}

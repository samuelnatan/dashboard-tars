// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Contas e peças do Guia: ele só lê o próprio texto, não chama o servidor.

// tira acentos e caixa, como a busca do protótipo
export const normal = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// telas que o Guia abre (endereços conferidos nas NOTAS)
export const TELA = { inicio: "/", estilos: "/estilos", vozes: "/voz", ajustes: "/ajustes" };

// chips "Mais buscados": [texto do chip, o que vai para a busca]
export const MAIS_BUSCADOS = [
  ["Caracteres", "caracteres"],
  ["Trocar a voz", "trocar a voz"],
  ["Referências", "referência"],
  ["Placa ocupada", "placa"],
  ["PC fraco", "pc fraco"],
  ["Login vencido", "login vencido"],
];

export const ATALHOS = [
  ["Procurar tudo", ["Ctrl", "K"]],
  ["Desfazer", ["Ctrl", "Z"]],
  ["Refazer", ["Ctrl", "Shift", "Z"]],
  ["Salvar versão", ["Ctrl", "S"]],
  ["Selecionar e mover", ["V"]],
  ["Lâmina (cortar)", ["B"]],
  ["Caber tudo", ["Shift", "Z"]],
];

export const TAMANHOS = [
  ["5.000", "~6 min, estimativa", "Curiosidades e listas rápidas"],
  ["12.000", "~14 min, estimativa", "Documentário padrão"],
  ["20.000", "~24 min, estimativa", "Histórias com vários capítulos"],
];

// peças de cada capítulo; "**texto**" vira negrito
export const h3 = (texto, id) => ({ t: "h3", texto, id });
export const p = texto => ({ t: "p", texto });
export const passos = itens => ({ t: "passos", itens });
export const funcoes = (itens, extra) => ({ t: "funcoes", itens, extra });
export const nota = (tipo, titulo, texto, turbo) => ({ t: "nota", tipo, titulo, texto, turbo });
export const figura = (tipo, legenda) => ({ t: "figura", tipo, legenda });
export const tabela = () => ({ t: "tabela" });
export const perguntas = itens => ({ t: "perguntas", itens });

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Tabelas e contas das telas do Kit de estilo. Só o Importar estilo fala com o servidor (importacao.js); o resto ainda não tem rota.
import { tamanhoTexto } from "./importacao.js";

export const ABAS = [
  { id: "criar", rotulo: "Criar estilo" },
  { id: "importar", rotulo: "Importar estilo" },
  { id: "personagens", rotulo: "Personagens 3D" },
];

export const abaInicial = query => {
  const a = query && query.get ? query.get("aba") : "";
  return ABAS.some(x => x.id === a) ? a : "criar";
};

export const PASSOS = [
  { titulo: "Base do estilo", dica: "Escolha o jeito do desenho" },
  { titulo: "Referências", dica: "Imagens que você gosta" },
  { titulo: "Ajustes", dica: "Cores, traço e luz" },
  { titulo: "Teste", dica: "Conferir e consertar" },
];

// as bases são as opções do assistente previstas no protótipo; a amostra é só um fundo de cor, não uma cena gerada
export const BASES = [
  { nome: "Pixel", desc: "Blocos quadradinhos, cara de jogo antigo.", fundo: "linear-gradient(180deg, #14163a 0 62%, #7c4dbd 62% 68%, #2a1a4a 68%)" },
  { nome: "Colagem", desc: "Recortes de papel, fotos e texturas.", fundo: "linear-gradient(120deg, #2a1a16 0 30%, #efaa45 30% 55%, #cba3ff 55% 80%, #2a1a16 80%)" },
  { nome: "Flat", desc: "Formas lisas, cores chapadas, sem sombra.", fundo: "linear-gradient(180deg, #262a5e 0 50%, #5c2a99 50% 75%, #7c4dbd 75%)" },
  { nome: "Palito", desc: "Bonequinhos de traço simples, bem direto.", fundo: "radial-gradient(circle at 35% 40%, transparent 9%, #f2ecf7 9% 11%, transparent 11%), #17121f" },
  { nome: "Reconstrução 3D", desc: "Lugares e épocas refeitos em 3D.", fundo: "linear-gradient(160deg, #0f1230 0 45%, #cba3ff 45% 55%, #3e2470 55%)" },
  { nome: "Base para estilo novo", desc: "Comece do zero e ensine o MOTOR MORPH com as suas próprias referências.", nova: true },
];

// o que a conferência do servidor mostra de cada pacote (resposta de /api/estilos/importar)
export const CONFERE = [
  { chave: "Nome", ler: r => r.nome }, { chave: "Código do estilo", ler: r => r.id },
  { chave: "Cenas", ler: r => String(r.cenas) }, { chave: "Tamanho", ler: r => tamanhoTexto(r.tamanho) },
  { chave: "Veio de", largo: true, ler: r => r.origem }, { chave: "Licença", largo: true, ler: r => r.licenca },
];

export const PARTES = ["Rosto", "Roupa", "Cores", "Proporção", "Poses"];

// a faixa "O que esta tela faz" lembra se foi fechada; não é segredo, é só preferência da tela
export function faixaFechada(chave) {
  try { return localStorage.getItem(chave) === "fechada"; } catch { return false; }
}
export function guardarFaixa(chave, aberta) {
  try { localStorage.setItem(chave, aberta ? "aberta" : "fechada"); } catch { /* sem armazenamento a tela só não lembra */ }
}

// entrada em cascata curta das listas (0,04 s entre itens); nada quando a pessoa pediu menos movimento
export const cascata = (i, reduzir) => (reduzir ? {} : {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: i * 0.04, duration: 0.3, ease: [0.2, 0.7, 0.2, 1] },
});

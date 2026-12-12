// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";
import { U } from "../../projeto.js";

// campos da ideia: [chave, rótulo, exemplo, máximo] (os mesmos de CAMPOS em longo.js)
export const CAMPOS = [["titulo", "Tema", "Ex.: o cão que virou soldado", 160], ["texto", "Ângulo", "o que você quer contar, em uma ou duas frases", 2000],
  ["publico", "Público", "Ex.: geral, quem gosta de cães e de história", 120], ["tom", "Tom", "Ex.: documental, emocionante", 160],
  ["idioma", "Idioma", "Português (Brasil)", 40],
  ["texto_capa", "Texto da capa", "opcional: vazio, a IA escolhe (ex.: CASAS *BARATAS|!QUE NINGUÉM QUER)", 60]];

// o servidor preenche material, busca e câmera com o padrão de cada tipo
export const TIPOS = [["noticia", "Notícia ou curiosidade", "filmagem e fotos reais do assunto, edição por cima; câmera no padrão"],
  ["animacao", "Animação por IA", "cenas criadas do zero: motion e imagens geradas, câmera dinâmica"]];

export const IDIOMAS = ["Português (Brasil)", "Português (Portugal)", "Espanhol", "Inglês"];

export const valoresDe = e => ({
  ...Object.fromEntries(CAMPOS.map(([k]) => [k, e[k] || (k === "idioma" ? "Português (Brasil)" : "")])),
  canal: e.canal || ""
});

// os canais com memória vêm de /api/config; o canal já gravado no projeto entra mesmo que tenha sumido de lá
export const canaisDe = (config, atual) => [...new Set([...((config && config.canais) || []), ...(atual ? [atual] : [])])];

export const criarProjeto = (campos, auto) =>
  api("/api/projetos", { ...campos, formato: "16:9", caracteres: 10000, iniciar: false, revisao: auto ? "direto" : "parar" });

// o pedido vira a 1ª mensagem da conversa do projeto; falhar aqui não impede o rascunho
export const anotar = (id, texto) => api(`/api/chat/${U(id)}/anotar`, { texto, quem: "voce" }).catch(() => null);

export async function lerPedido(id) {
  const r = await api(`/api/chat/${U(id)}`);
  const m = (r.mensagens || []).find(x => x.quem === "voce");
  return m ? m.texto : "";
}

export const mudarAutomatico = (id, ligado) => api(`/api/blocos/${U(id)}/automatico`, { ligado });
export const listarPastas = async () => (await api("/api/pastas")).pastas || [];
export const porNaPasta = (id, pasta) => api(`/api/projetos/${U(id)}/pasta`, { pasta });

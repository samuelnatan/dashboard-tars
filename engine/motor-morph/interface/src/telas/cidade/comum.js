// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { hrefDe } from "../../rota.js";

export const U = encodeURIComponent;

// os seis estados de uma casa: a palavra e a forma (o sinal) dizem o estado; a cor só reforça
export const ESTADOS = {
  parada: { palavra: "Parada" },
  trabalhando: { palavra: "Trabalhando" },
  esperando: { palavra: "Esperando você" },
  concluida: { palavra: "Concluída" },
  erro: { palavra: "Com erro" },
  pendencia: { palavra: "Com pendência" },
};
export const palavraDoEstado = e => (ESTADOS[e] || { palavra: "Não informado" }).palavra;

// estado do vídeo inteiro (campo estado de ruas[].videos[] e de avulsos)
export const ESTADOS_VIDEO = {
  ocioso: "Parado", processando: "Em produção", esperando_voce: "Esperando você",
  concluido: "Pronto", erro: "Com erro", pendencia: "Com pendência",
};
export const palavraDoVideo = e => ESTADOS_VIDEO[e] || "Não informado";

export const CASA_NOME = {
  escriba: "Escriba", barda: "Barda", professora: "Professora", pintora: "Pintora", copista: "Copista",
  ferreiro: "Ferreiro", cozinha: "Cozinha", cartazista: "Cartazista", guarda: "Guarda",
};

// "Rua Exemplo"; se o canal já se chama "Rua Algo", não repete a palavra
export const nomeDaRua = n => (/^rua\s/i.test(String(n || "")) ? String(n) : `Rua ${n}`);
// "Bairro das Feiras": se o nome já começa com "Bairro", não repete a palavra
export const nomeDoBairro = n => (/^bairro\s/i.test(String(n || "")) ? String(n) : `Bairro ${n}`);
// a segunda linha da casa só entra quando explica algo (o texto "Parada" repetido não explica nada)
export const explicacao = c => {
  const pal = palavraDoEstado(c.estado);
  const t = String(c.texto || "").trim().replace(new RegExp("^" + pal + "\\b\\s*", "i"), "") // "Parada (+2 vídeos)" não repete a palavra do estado
    .replace(/\(\+(\d+) vídeos?\)/, (_, n) => `(e mais ${n} vídeo${n === "1" ? "" : "s"})`).replace(/^\((.*)\)$/, "$1");
  return t;
};
// arquivo que o leitor não conseguiu abrir, em português: sem ".json" nem nome de arquivo cru; o nome do canal vai à parte
// o apelido de código do arquivo nunca aparece: vira o nome da rua se ela é conhecida, senão nada
export function pendenciaLeitor(x, ruas) {
  const onde = String(x.onde || ""), texto = String(x.texto || "");
  if (/\.json$/i.test(onde) && /Oráculo/i.test(texto)) {
    const id = onde.replace(/\.json$/i, "");
    const r = (ruas || []).find(y => y.id === id || y.id === "video:" + id || (y.apelidos || []).includes(id));
    return { texto: "Um canal do Oráculo não pôde ser lido.", nome: r && r.nome ? nomeDaRua(r.nome) : "" };
  }
  return { texto: texto.replace(/[\w.-]+\.json/gi, "um arquivo"), nome: "" };
}
// o aviso do servidor ao renomear, sem a palavra interna "apelido"
export const avisoDeRenomear = t => (/apelido|nome antigo/i.test(String(t)) ? "Os vídeos antigos continuam nesta rua, mesmo com o nome novo." : String(t));
export const semArquivo = t => String(t || "").replace(/[\w.-]+\.json/gi, "um arquivo");
// o que o Oráculo grava em inglês, em português
export const STATUS_AGENDA = { draft: "rascunho", production: "em produção", scheduled: "agendado", published: "publicado" };
export const GRAVIDADE = { alta: 0, media: 1, baixa: 2 };
export const PALAVRA_GRAVIDADE = { alta: "Grave", media: "Atenção", baixa: "Aviso" };

// o servidor manda endereço de tela já pronto (/p/<id>/roteiro, /navegador, /conexoes/cerebros); null quando não há vídeo ligado
export const hrefDoStudio = endereco => (endereco ? hrefDe(endereco) : null);

export function haTempo(s) {
  if (s === null || s === undefined || s < 0) return "";
  if (s < 60) return `há ${Math.round(s)} s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dias`;
}

// "2026-12-06" -> "06/12"; "2026-12-04 07:12:40" -> "04/12 07:12"
export function dataCurta(d) {
  const m = /^\d{4}-(\d\d)-(\d\d)(?:[ T](\d{2}:\d{2}))?/.exec(d || ""); // \d{2}, não \d\d: a conferência de caminhos da gratuita confunde "d", dois-pontos e barra com uma unidade de disco
  return m ? `${m[2]}/${m[1]}${m[3] ? " " + m[3] : ""}` : "não informado";
}

// ruas agrupadas pelo texto do bairro: uma seção por bairro, "Sem bairro" no fim (a ordem das ruas é a do servidor)
export function porBairro(ruas) {
  const mapa = new Map();
  for (const r of ruas || []) {
    const b = (r.bairro || "").trim();
    if (!mapa.has(b)) mapa.set(b, []);
    mapa.get(b).push(r);
  }
  const nomes = [...mapa.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (mapa.has("")) nomes.push("");
  return nomes.map(b => ({ bairro: b, titulo: b || "Sem bairro", ruas: mapa.get(b) }));
}

// a casa foi calculada com palpite (certeza "inferido") em algum vídeo?
export const estimada = casa => (casa.videos || []).some(v => v.certeza === "inferido");

// 246 -> "4 min 6 s"; sem número: "não informado"
export function duracao(s) {
  if (typeof s !== "number" || s < 0) return "não informado";
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${Math.round(s % 60)} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const SELO_GUARDA = { aprovou: "Aprovou", barrou: "Barrou", ainda_nao: "Ainda não conferiu" };

// a casa e a folha da moradora têm o mesmo nome, menos a Cozinha (casa) que é a Cozinheira (folha)
export const FOLHA_DA_CASA = { cozinha: "cozinheira" };

// o selo da Guarda de um vídeo (campo "guarda" que o servidor manda em cada vídeo da rua)
export const seloDaGuarda = g => (SELO_GUARDA[g] || "não informado").toLowerCase();
// o servidor manda só os 30 vídeos mais recentes de cada rua: com 30 a conta é parcial
export const MAX_VIDEOS_RUA = 30;

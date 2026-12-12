// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api, enviarArquivo } from "../../api.js";
import { U } from "../../projeto.js";

// as mesmas rotas da tela clássica da direção (tela-direcao.js); o servidor valida tudo
export const lerStoryboard = id => api("/api/direcao/storyboard/" + U(id));
export const aprovarStoryboard = id => api(`/api/projetos/${U(id)}/aprovar-storyboard`, {});
export const salvarCena = (id, n, campos) => api(`/api/projetos/${U(id)}/cena/${n}`, campos);
export const dividirCena = (id, n) => api("/api/direcao/dividir/" + U(id), { n });
export const moverLimite = (id, n, t) => api("/api/direcao/limite/" + U(id), { n, t });
export const lerHistorico = id => api(`/api/projetos/${U(id)}/historico`);
export const lerGuias = () => api("/api/direcao/guias");
export const lerEstilosArte = () => api("/api/estilos-arte");
export const copiarEstiloArte = corpo => api("/api/estilos-arte/copia", corpo);
export const calcularMontagem = (id, ritmo) => api("/api/direcao/montagem/" + U(id), { ritmo });
export const sugerirEstilos = (id, forcar) => api("/api/direcao/estilos/" + U(id), { forcar: !!forcar });
export const enviarAvatar = (id, arquivo) => enviarArquivo(`/api/projetos/${U(id)}/importar-avatar`, arquivo);
export const arquivoDe = (id, nome) => `/arquivo/${U(id)}/${nome}`;
export const folhaDe = eid => "/api/direcao/folha/" + U(eid);

// a foto vai crua, com o nome e a posição do personagem no cabeçalho, como na tela clássica
export async function enviarFoto(id, indice, arquivo) {
  const r = await fetch(`/api/projetos/${U(id)}/foto-personagem`, {
    method: "POST", headers: { "X-Nome": encodeURIComponent(arquivo.name), "X-Indice": String(indice) }, body: arquivo
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || r.statusText || `erro ${r.status}`);
  return j;
}

export const FUNCOES = ["Abertura", "Contexto", "Explicar a sequência", "Exemplo", "Virada", "Revelação", "Conclusão"];
export const MATERIAL = { estoque: "Filmagem / foto de banco", ia: "Imagem gerada", motion: "Motion", proprio: "Seu material" };
export const ESTADO = { pendente: ["pendente", "selo selo-breve"], rever: ["a revisar", "selo"], aprovada: ["aprovada", "selo selo-ok"] };

export const PM_TIPOS = [["video_real", "Vídeo real", "#3ddc97"], ["imagem_real", "Imagem real", "#7aa7ff"], ["imagem_gerada", "Imagem gerada", "#ff8a3d"],
  ["video_gerado", "Vídeo gerado", "#ffd84d"], ["motion_inteiro", "Motion inteiro", "#b39bff"]];
export const PM_NOME = { ...Object.fromEntries(PM_TIPOS.map(x => [x[0], x[1]])), preto: "Tela preta de fim" };
export const PM_COR = { ...Object.fromEntries(PM_TIPOS.map(x => [x[0], x[2]])), preto: "#000" };
// storyboards antigos não trazem o material: vale o tipo planejado
export const PM_DO_TIPO = { estoque: "video_real", ia: "imagem_gerada", motion: "motion_inteiro", preto: "preto" };
export const PM_RITMOS = [["rapido", "Rápido", "takes de 3 a 6 s"], ["intercalado", "Intercalado", "alterna curto (4 a 6 s) e longo (8 a 12 s)"],
  ["lento", "Lento (padrão)", "takes calmos de 9 a 15 s"]];
export const PM_INTENS = [["leve", "Leve", "cartão e moldura em 1 a cada 6 planos; o resto em tela cheia e limpa"], ["media", "Média", "cartão e moldura em 1 a cada 3 planos, cor inteira"],
  ["forte", "Forte", "cartão e moldura em 1 a cada 2 planos, cor inteira"], ["total", "Total", "todo plano real dentro da moldura do estilo"]];

export const listaCenas = s => String(s || "").split(/[,\s]+/).map(Number).filter(n => n > 0);
export const virgula = n => String(n).replace(".", ",");
export const bloqueadoDe = p => p.estado === "rodando";

// as cenas do projeto com a função e o estado que o storyboard guarda
export function mesclarCenas(p, sb) {
  const extra = Object.fromEntries(((sb && sb.cenas) || []).map(x => [x.n, x]));
  return (p.cenas || []).map(x => (extra[x.n] ? { ...x, funcao: extra[x.n].funcao, estado: extra[x.n].estado } : x));
}

// quais guias automáticos entram agora: a mesma conta da tela clássica
export function autoGuias(e) {
  const c = e.camera || {}, pct = (e.ritmo || {}).motion_pct ?? 40;
  return { storyboard: true, camera: c.variar !== false || !!c.takes, luz: !!c.escopo, continuidade: (e.personagens || []).length > 0,
    composicao: pct > 0, acoes_fala: pct > 0, relogio: pct > 0 };
}

export function custoTexto(c) {
  if (!c) return null;
  if (!c.imagens) return { texto: "Nenhuma imagem gerada planejada (fora as que cobrirem falta de material real, com aviso)." };
  if (c.provedor === "desligado") return { texto: `${c.imagens} imagens geradas planejadas, mas o gerador está desligado em Configurar APIs.`, erro: true };
  const nome = { pollinations: "Pollinations (grátis)", openai: "API da OpenAI (GPT)", gemini: "API do Gemini" }[c.provedor] || c.provedor;
  const usd = v => "US$ " + Number(v || 0).toFixed(2).replace(".", ",");
  const preco = c.por_imagem_usd
    ? ` · ${usd(c.min_usd)}${c.max_usd > c.min_usd ? ` a ${usd(c.max_usd)} (o juiz pode pedir até ${c.tentativas} tentativas)` : ""} pelo preço de tabela; confira na sua conta`
    : " · sem custo";
  return { texto: `Estimativa antes de gerar: ${c.imagens} imagens no ${nome}${preco}. Falta de material real vira imagem gerada a mais, sempre com aviso.` };
}

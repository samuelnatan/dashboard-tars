// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api, enviarArquivo } from "../../api.js";
import { U, configurar } from "../../projeto.js";

// as mesmas listas da tela clássica (tela-audio.js)
export const INTENS = [["baixa", "Baixa", -26], ["media", "Média", -20], ["alta", "Alta", -15]];
export const CLIMAS = [["ambiente", "Ambiente"], ["suspense", "Suspense"], ["terror", "Terror"], ["epica", "Épica"], ["triste", "Triste"], ["misteriosa", "Misteriosa"],
  ["energia", "Energia"], ["calma", "Calma"], ["alegre", "Alegre"], ["corporativa", "Corporativa"]];
export const ESTILOS = [["classica", "Clássica"], ["faixa", "Palavra em destaque"], ["grande", "Grande"], ["karaoke", "Karaokê"], ["serifa", "Minimalista"], ["unica", "Palavra única"]];
export const DESTAQUES = ["#7C4DFF", "#F1EFFF", "#FFD84D"];
export const EXT_MUSICA = /\.(mp3|wav|m4a|ogg|flac)$/i;

export const num = (x, c = 1) => String((+x).toFixed(c)).replace(".", ",");
export const pct = (v, min, max) => `${Math.round(((+v - min) / (max - min)) * 100)}%`;
const p2 = n => String(n).padStart(2, "0");
// "00:03,6" como nos blocos do protótipo
export const tLeg = x => { x = Math.max(0, +x || 0); return `${p2(Math.floor(x / 60))}:${(x % 60).toFixed(1).padStart(4, "0").replace(".", ",")}`; };

// o que está salvo no projeto vira o estado da tela (mesmos padrões de audioIni na tela clássica)
export function iniMus(e) {
  const m = e.musica_cfg || {};
  return { ligada: m.ligada ?? !!e.musica, musica: e.musica || null, voz_db: m.voz_db ?? 0, musica_db: m.musica_db ?? -26,
    reduzir_na_fala: m.reduzir_na_fala !== false, sobe_nas_pausas: m.sobe_nas_pausas !== false, primeiro_minuto: m.primeiro_minuto !== false,
    entrada_s: m.entrada_s ?? 2, saida_s: m.saida_s ?? 2, destacar_momentos: !!m.destacar_momentos, clima: m.clima || "", buscar_nova: !!m.buscar_nova };
}
export function iniLeg(e) {
  const l = e.legenda_cfg || {};
  return { mostrar: l.mostrar !== false && e.legenda !== "nenhuma", estilo: l.estilo || "classica", tamanho: l.tamanho || "medio",
    posicao: l.posicao || "inferior", margem: l.margem ?? 0.5, cor: l.cor || "#FFFFFF", destaque: l.destaque || "#FFD84D",
    modo: e.legenda && e.legenda !== "nenhuma" ? e.legenda : "palavra", max_linhas: l.max_linhas === 2 ? 2 : 1, exportar_srt: l.exportar_srt !== false };
}
export const iniEf = e => { const f = e.efeitos || {}; return { ligado: !!f.ligado, eventos: (f.eventos || []).map(x => ({ ...x })) }; };

const musCfg = ({ musica, ...cfg }) => cfg;
export const legCfg = ({ modo, ...cfg }) => cfg;
export const salvarMus = (id, m) => configurar(id, { musica: m.ligada ? m.musica : null, musica_cfg: musCfg(m) });
export const salvarLeg = (id, l, extra) => configurar(id, { legenda: l.mostrar ? l.modo : "nenhuma", legenda_cfg: legCfg(l), ...(extra || {}) });

export const lerEstado = id => api(`/api/audio/${U(id)}/estado`);
export const lerMusicas = () => api("/api/musicas");
export const lerSegmentos = id => api(`/api/projetos/${U(id)}/segmentos`);
export const importarMusica = (id, f) => enviarArquivo(`/api/projetos/${U(id)}/importar-musica`, f);
export const previaMixagem = id => api(`/api/projetos/${U(id)}/previa-mixagem`, {});
export const previaLegenda = l => api("/api/legenda/previa", legCfg(l));
export const lerSrt = texto => api("/api/ler-srt", { texto });
export const sugerirEfeitos = id => api(`/api/audio/${U(id)}/sugerir-efeitos`, {});
export const removerEfeito = (id, arquivo) => api(`/api/audio/${U(id)}/remover-efeito`, { arquivo });
export const urlEfeito = (id, arq) => `/arquivo/${U(id)}/efeitos/${encodeURIComponent(arq)}`;
export const urlMusica = c => "/api/musica?caminho=" + encodeURIComponent(c);

// grava os efeitos no projeto e pede o plano com o início de cada som (como auSalvarEf)
export async function salvarEfeitos(id, ef) {
  await configurar(id, { efeitos: ef });
  return api(`/api/audio/${U(id)}/plano-efeitos`, { eventos: ef.eventos });
}
export async function importarEfeito(id, f, fonte, licenca) {
  const dados = await new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => erro(new Error("Não deu para ler o arquivo."));
    r.readAsDataURL(f);
  });
  return api(`/api/audio/${U(id)}/importar-efeito`, { nome: f.name, fonte, licenca, dados });
}

const tSrt = x => {
  const ms = Math.round(Math.max(0, +x || 0) * 1000);
  return `${p2(Math.floor(ms / 3600000))}:${p2(Math.floor(ms / 60000) % 60)}:${p2(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
};
// o .srt sai dos mesmos blocos que o servidor devolveu; nada é recalculado aqui
export function baixarSrt(segs, nome) {
  const txt = segs.map((s, i) => `${i + 1}\n${tSrt(s.ini)} --> ${tSrt(s.fim)}\n${s.texto}\n`).join("\n");
  const url = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = String(nome || "legenda").replace(/[\\/:*?"<>|]+/g, "_") + ".srt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

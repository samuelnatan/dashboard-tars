// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Textos fixos das cenas de motion no idioma do vídeo (por exemplo "NESTA EDIÇÃO" num vídeo em espanhol).
// As cenas escrevem alguns rótulos dentro do próprio HTML, em português. Esta função roda dentro da página, antes dos
// scripts da cena, e troca esses rótulos na hora de desenhar (canvas 2D) e no texto que já vem no HTML.
// `rot` = {texto em português: tradução} (motion_pacotes/_comum/rotulos.json, já no idioma do vídeo); "{}" é o pedaço
// que a cena preenche. Só troca o texto INTEIRO, e nunca o que veio do roteiro (MOTOR_MORPH.campos). Devolve o tradutor.
export function instalar(rot) {
  const g = globalThis, esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regras = Object.entries(rot)
    .map(([k, v]) => (/[:·]$/.test(k) ? [k + "{}", v + "{}"] : [k, v]))  // "MAIOR:" aceita o que a cena escreve depois
    .sort((a, b) => b[0].length - a[0].length)
    .map(([k, v]) => [new RegExp("^(\\s*)" + k.split("{}").map(esc).join("(.*?)") + "(\\s*)$", "s"), v]);
  const textos = v => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textos) : [];
  let campos = null;
  const tr = s => {
    if (typeof s !== "string" || !s.trim()) return s;
    campos ??= new Set(textos((g.MOTOR MORPH || {}).campos).map(x => x.trim().toLowerCase()));
    if (campos.has(s.trim().toLowerCase())) return s;  // veio do roteiro: já está no idioma do vídeo
    for (const [re, v] of regras) {
      const m = re.exec(s);
      if (m) { let i = 1; return m[1] + v.replace(/\{\}/g, () => m[++i] ?? "") + m[m.length - 1]; }
    }
    return s;
  };
  for (const C of [g.CanvasRenderingContext2D, g.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    for (const nome of ["fillText", "strokeText", "measureText"]) {  // medir junto: a cena calcula a largura do rótulo antes
      const original = C.prototype[nome];
      C.prototype[nome] = function (s, ...resto) { return original.call(this, tr(s), ...resto); };
    }
  }
  if (g.document) g.document.addEventListener("DOMContentLoaded", () => {
    const troca = n => { const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; };
    const varre = raiz => {
      if (raiz.nodeType === 3) return troca(raiz);
      const w = g.document.createTreeWalker(raiz, 4);  // 4 = só nós de texto
      for (let n; (n = w.nextNode());) troca(n);
    };
    varre(g.document.body);
    // 15/11: muitas cenas montam o SVG/DOM depois de carregar as fontes ("PROVA Nº 01"): o que nasce depois também troca
    if (g.MutationObserver) new g.MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === "characterData") troca(m.target);
        else for (const n of m.addedNodes) varre(n);
      }
    }).observe(g.document.body, {childList: true, subtree: true, characterData: true});
  });
  return tr;
}

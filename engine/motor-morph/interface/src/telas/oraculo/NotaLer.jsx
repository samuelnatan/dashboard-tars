// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useMemo, useRef } from "react";
import { renderMarkdown } from "./nucleo.js";
import { enderecoAnexo } from "./dados.js";

const normalizar = v => v.trim().toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

function irPara(caixa, chave) {
  if (!chave || !caixa) return;
  const titulo = [...caixa.querySelectorAll("[data-heading]")].find(h => normalizar(h.dataset.heading) === normalizar(chave));
  if (!titulo) return;
  titulo.tabIndex = -1;
  titulo.focus({ preventScroll: true });
  titulo.scrollIntoView({ block: "nearest" });
}

// a nota pronta para ler; os links entre notas e as imagens de anexo ligam como attachPreviews e goToHeading do antigo
export default function NotaLer({ markdown, caminho, entradas, anexos, notaId, secao, aoAbrirNota, aoAbrirAnexo }) {
  const caixa = useRef(null);
  const primeira = useRef(secao);
  const pronto = useMemo(() => renderMarkdown(markdown, caminho, entradas), [markdown, caminho, entradas]);

  useEffect(() => {
    if (!caixa.current) return;
    for (const img of caixa.current.querySelectorAll("img[data-blob]")) {
      const a = anexos.find(x => x.id === img.dataset.blob);
      if (a) img.src = enderecoAnexo(a);
    }
  }, [pronto, anexos]);

  useEffect(() => { irPara(caixa.current, primeira.current); }, []);

  const clicar = ev => {
    const alvo = ev.target.closest("[data-action]");
    if (!alvo || !caixa.current || !caixa.current.contains(alvo)) return;
    const { action, id = "", key = "" } = alvo.dataset;
    if (action === "note-anchor") irPara(caixa.current, key);
    else if (action === "open-note") {
      if (id === notaId) irPara(caixa.current, key);
      else aoAbrirNota(id, key);
    } else if (action === "open-asset") {
      const a = anexos.find(x => x.id === id);
      if (a) aoAbrirAnexo(a);
    }
  };

  if (!pronto) return <p className="texto-p">Esta nota está vazia. Volte para Editar e escreva.</p>;
  // ÚNICA exceção de HTML pronto: renderMarkdown (oraculo/web/markdown.js, com testes) já devolve o texto escapado
  return <div ref={caixa} className="on-md" onClick={clicar} dangerouslySetInnerHTML={{ __html: pronto }} />;
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId } from "react";
import { Info } from "lucide-react";
import { SELO, arquivoUrl, rev } from "./dados.js";

const TOM = { motion: "tom-roxo", foto: "tom-ambar", video: "tom-noite" };

// miniatura de uma cena: o arquivo dela quando já existe; nada toca sozinho
export function Miniatura({ id, c, grande = false, children }) {
  const arq = c.meio === "motion" ? c.clipe : c.arquivo;
  const video = c.meio === "motion" || c.meio === "video";
  const cls = "mini-169 cn-mini " + (c.tipo === "ia" ? "tom-coral" : TOM[c.meio] || "tom-roxo");
  return (
    <span className={cls}>
      {arq ? (video
        ? <video className="cn-mini-midia" src={arquivoUrl(id, arq) + (grande ? "" : "#t=0.5")} muted playsInline preload="metadata"
            controls={grande} aria-label={grande ? `Vídeo da cena ${c.n + 1}` : undefined} />
        : <img className="cn-mini-midia" src={arquivoUrl(id, arq)} loading="lazy" alt={grande ? `Imagem da cena ${c.n + 1}` : ""} />)
        : <span className="cn-mini-sem">{c.meio === "motion" || c.tipo === "motion" ? "motion ainda não renderizado" : "sem material"}</span>}
      {children}
    </span>
  );
}

export function LinhaRev({ nome, dica, k }) {
  const [texto, tom] = rev(k);
  return (
    <div className="cn-rev">
      <span>{nome}<span className="cn-dica" title={dica}><Info className="ico ico-p" aria-hidden="true" /><span className="cn-oculto">{dica}</span></span></span>
      <span className={SELO[tom]}>{texto}</span>
    </div>
  );
}

export function Chave({ ligada, aoMudar, titulo, texto, desligada }) {
  const id = useId();
  return (
    <label className="cn-chave" htmlFor={id}>
      <input id={id} type="checkbox" checked={!!ligada} disabled={desligada} onChange={ev => aoMudar(ev.target.checked)} />
      <span className="cn-chave-texto"><strong>{titulo}</strong>{texto && <span className="texto-p">{texto}</span>}</span>
    </label>
  );
}

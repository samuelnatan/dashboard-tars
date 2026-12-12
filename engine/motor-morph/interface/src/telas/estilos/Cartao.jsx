// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Star } from "lucide-react";
import { cartaz, familia, fundoAmostra } from "./dados.js";

// o muted vai na propriedade antes do play, senão o navegador barra o vídeo
const ligarVideo = v => { if (v) { v.muted = true; v.play().catch(() => {}); } };

export default function Cartao({ e, capa, fav, sel, tocar, focavel = true, aoEscolher, aoFav, className = "", ...mov }) {
  const tab = focavel ? 0 : -1;
  return (
    <motion.div layout layoutId={`estilo-${e.id}`} className={`estilo ${className}${sel ? " selecionado" : ""}`} onClick={aoEscolher} {...mov}>
      <button type="button" className="estilo-escolher" tabIndex={tab} aria-pressed={sel} aria-label={`Ver a ficha de ${e.nome}`}>
        <span className="estilo-amostra" style={capa.capa ? undefined : fundoAmostra(e)}>
          {capa.capa ? <img src={cartaz(e.id)} alt="" loading="lazy" draggable={false} /> : <b aria-hidden="true">Aa</b>}
          {tocar && capa.demo ? <video ref={ligarVideo} src={capa.demo} loop playsInline muted /> : null}
        </span>
      </button>
      <span className="estilo-info">
        <span className="estilo-linha">
          <span className="estilo-nome" title={e.nome}>{e.nome}</span>
          <button type="button" className="bt-estrela" tabIndex={tab} aria-pressed={fav} data-fn="es_favoritos"
            aria-label={fav ? `Tirar ${e.nome} dos favoritos` : `Pôr ${e.nome} nos favoritos`}
            onClick={ev => { ev.stopPropagation(); aoFav(); }}>
            <Star className="ico ico-p" />
          </button>
        </span>
        <span className="estilo-bom">{familia(e)}</span>
      </span>
    </motion.div>
  );
}

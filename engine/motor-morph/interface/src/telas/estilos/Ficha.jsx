// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { BookOpen, Star, Video } from "lucide-react";
import { cartaz, familia, fundoAmostra, onde } from "./dados.js";
import { hrefDe } from "../../rota.js";
import { estaFora } from "../../dados.js";

const FORMATO = { "9:16": "Shorts 9:16", "16:9": "Longos 16:9" };
const PONTO = { ok: "ponto", at: "ponto atraso" };

export default function Ficha({ e, capa, fav, aoFav, gerando, aoGerar, aviso, aoGuia, estudo, alvoFixo, aoAplicar }) {
  const [rodaOnde, tom] = onde(e);
  const cores = (e.cores || []).slice(0, 5);
  const paletas = e.paletas || [];
  return (
    <aside className="ficha" aria-label="Ficha do estilo" aria-live="polite">
      <div className="ficha-amostra" data-fn="es_visualizador">
        <span className="estilo-amostra" style={capa.capa ? undefined : fundoAmostra(e)}>
          {capa.capa ? <img src={cartaz(e.id)} alt={`Cartaz de ${e.nome}`} /> : <b aria-hidden="true">Aa</b>}
        </span>
        {capa.demo ? (
          <p className="texto-p ficha-nota">A demonstração toca no cartão em foco da galeria. São dados de exemplo, não o seu vídeo.</p>
        ) : (
          <>
            <button type="button" className="bt bt-pequeno" onClick={aoGerar} disabled={!!gerando} data-fn="es_visualizador">
              {gerando === e.id ? "Gravando a demonstração na placa…" : "Gravar a demonstração (placa de vídeo)"}
            </button>
            <p className="texto-p ficha-nota">Este modelo ainda não tem demonstração gravada.</p>
          </>
        )}
        {aviso && <p className="texto-p dica-erro ficha-nota" role="alert">{aviso}</p>}
      </div>

      <div className="ficha-cab">
        <h2 className="ficha-nome" title={e.nome}>{e.nome}</h2>
        <p className="ficha-formato">{estaFora("shorts") ? "Longos 16:9" : FORMATO[e.formato_ideal] || "Longos e Shorts"}</p>
      </div>

      <dl className="ficha-dados">
        <div><dt>Família</dt><dd>{familia(e)}</dd></div>
        <div><dt>Onde roda</dt><dd>{PONTO[tom] && <span className={PONTO[tom]} />}<span>{rodaOnde}</span></dd></div>
        {e.uso && <div><dt>Cenas</dt><dd>{`Cena inteira: ${e.uso.inteiras} · Por cima da filmagem: ${e.uso.por_cima}`}</dd></div>}
        {e.resumo && <div><dt>Bom para</dt><dd>{e.resumo}</dd></div>}
        {(cores.length > 0 || paletas.length > 0) && (
          <div><dt>Paletas</dt><dd>
            {cores.length > 0 && <span className="paleta" aria-hidden="true">{cores.map((c, i) => <i key={i} style={{ background: c }} />)}</span>}
            {paletas.length > 0 && <span>{paletas.join(" · ")}</span>}
          </dd></div>
        )}
      </dl>

      <div className="ficha-acoes">
        <button type="button" className="bt bt-principal" onClick={aoAplicar} data-fn="es_aplicar"
          title={alvoFixo ? `Gravar este estilo no projeto ${alvoFixo}` : "Escolher o projeto e gravar este estilo nele"}>
          <Video className="ico" />{alvoFixo ? "Aplicar ao projeto" : "Usar num projeto"}
        </button>
        {estudo && (
          <a className="bt" href={hrefDe("/mimico/" + encodeURIComponent(estudo.id))} data-fn="es_mimico">Ver o estudo no Mímico</a>
        )}
        <button type="button" className="bt bt-fantasma" onClick={aoGuia} disabled={!e.guia} title={e.guia ? undefined : "Este estilo não tem guia escrito"} data-fn="es_guia">
          <BookOpen className="ico" />Ler o guia
        </button>
        <button type="button" className="bt bt-fantasma ficha-fav" aria-pressed={fav} onClick={aoFav} data-fn="es_favoritos">
          <Star className="ico" />{fav ? "Nos ★ Favoritos" : "Pôr nos ★ Favoritos"}
        </button>
      </div>
    </aside>
  );
}

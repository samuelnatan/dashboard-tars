// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { seg } from "../projeto/comum.js";
import { compatDe, durDe, ehLink, epocaDe, nomeProv, qualidadeDe, segTxt, usarMaterial } from "./dados.js";
import { LinhaRev } from "./pecas.jsx";

// o material escolhido: prévia, trecho do YouTube, origem, critérios do juiz e "Usar nesta cena"
export default function MaterialDetalhe({ id, c, s, a, quando, aoUsado }) {
  const avisar = useAvisar();
  const dur = durDe(c);
  const yt = !!s && s.provedor === "youtube";
  const max = s ? Math.max(1, Math.floor(s.duracao || 60)) : 60;
  const [ini, setIni] = useState(0);
  const [fim, setFim] = useState(() => (yt ? Math.min(s.duracao || dur, Math.round(dur + 1)) : 0));
  const [motivo, setMotivo] = useState("");
  const [conferi, setConferi] = useState(false);
  const [enviando, setEnviando] = useState(false);

  if (!s) return <div className="cn-prev cn-prev-vazia"><span className="texto-p">Escolha um resultado para ver os detalhes.</span></div>;

  const mudarIni = v => { setIni(v); if (fim <= v) setFim(Math.min(max, v + 1)); };
  const mudarFim = v => setFim(v <= ini ? Math.min(max, ini + 1) : v);
  const usar = async () => {
    setEnviando(true);
    try { await usarMaterial(id, c.n, s, { motivo, ini, fim }); avisar(`Material usado na cena ${c.n + 1}. Na Produção, Retomar refaz só as cenas trocadas.`); aoUsado(c.n); }
    catch (e) { avisar(e.message, "erro"); setEnviando(false); }
  };

  return (
    <div className="cn-detalhe">
      <div className="cn-prev">
        {s.meio === "video" && !yt
          ? <video controls muted playsInline preload="metadata" src={s.arquivo_url} aria-label="Prévia do material" />
          : <img src={s.miniatura} alt={s.titulo || "Prévia do material"} />}
      </div>
      {yt ? (
        <div className="cn-trecho-yt">
          <label>Início<input type="range" min="0" max={max} step="0.5" value={ini} onChange={e => mudarIni(+e.target.value)} /></label>
          <label>Fim<input type="range" min="1" max={max} step="0.5" value={fim} onChange={e => mudarFim(+e.target.value)} /></label>
          <span role="status">{seg(ini)} – {seg(fim)} ({segTxt(fim - ini)})</span>
        </div>
      ) : s.meio === "video" ? (
        <p className="texto-p">Clipe de {s.duracao ? segTxt(s.duracao) : "duração desconhecida"} · a cena usa {segTxt(dur)} a partir do início.</p>
      ) : null}

      <dl className="cn-tab">
        <dt>Fonte</dt><dd>{nomeProv(s.provedor)}</dd>
        <dt>Autor</dt><dd>{s.autor || "A verificar"}</dd>
        <dt>Página de origem</dt>
        <dd>{ehLink(s.pagina) ? <a href={s.pagina} target="_blank" rel="noopener noreferrer">Abrir fonte<ExternalLink className="ico ico-p" /></a> : "—"}</dd>
        <dt>Licença</dt><dd className={s.reuso === false ? "cn-erro" : ""}>{s.licenca || "A verificar"}</dd>
        <dt>Data da consulta</dt><dd>{quando || "—"}</dd>
      </dl>

      <p className="cn-rot">Critérios para esta cena</p>
      <LinhaRev nome="Compatibilidade com a fala" dica="O material mostra o assunto da fala? (juiz visual)" k={compatDe(a)} />
      <LinhaRev nome="Época/local" dica="Elementos de outra época ou lugar contam como erro." k={epocaDe(a)} />
      <LinhaRev nome="Qualidade" dica="Resolução, marca d'água, texto na tela." k={qualidadeDe(a)} />
      {a && a.observado && <p className="texto-p">Juiz: {String(a.observado)}{(a.problemas || []).length ? " · " + a.problemas.join(", ") : ""}</p>}

      <label className="cn-campo">
        <span>Motivo da escolha</span>
        <textarea className="campo cn-motivo" maxLength={300} placeholder="Explique por que este material foi escolhido…" value={motivo} onChange={e => setMotivo(e.target.value)} />
      </label>

      <div className="cn-usar">
        <label className="cn-ck"><input type="checkbox" checked={conferi} onChange={e => setConferi(e.target.checked)} />Conferi a origem e os termos</label>
        <button type="button" className="bt bt-principal" disabled={!conferi || enviando || s.reuso === false} onClick={usar}>
          <Sparkles className="ico" />{enviando ? "Baixando…" : "Usar nesta cena"}
        </button>
        {s.reuso === false && <p className="texto-p cn-erro">A licença deste material não permite reuso.</p>}
        <p className="texto-p">Valide o material antes de aprovar. O botão usa esta cena e preserva as demais.</p>
      </div>
    </div>
  );
}

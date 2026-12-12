// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { seg } from "./comum.js";
import { pct } from "./dadosProducao.js";

// o vídeo de verdade: o bloco pronto (com o início dele no vídeo final) ou o vídeo montado
export default function PdPlayer({ src, capa, tag, msg, T, ofs = 0, soBloco, videoRef, aoTempo }) {
  const avisar = useAvisar();
  const [tocando, setTocando] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  useEffect(() => { setTocando(false); setT(0); setDur(0); }, [src]);

  const mostrar = () => {
    const v = videoRef.current;
    if (!v) return;
    setT(v.currentTime); setDur(v.duration || 0); setTocando(!v.paused);
    if (aoTempo) aoTempo(ofs + v.currentTime);
  };
  const tocar = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(e => avisar(e.message || String(e), "erro")); else v.pause();
  };
  const pular = ev => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const r = ev.currentTarget.getBoundingClientRect();
    v.currentTime = (ev.clientX - r.left) / r.width * v.duration;
  };
  const tecla = ev => {
    const v = videoRef.current;
    if (!v || !v.duration || (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight")) return;
    ev.preventDefault();
    v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (ev.key === "ArrowLeft" ? -5 : 5)));
  };
  const fim = soBloco ? ofs + dur : dur || T;
  const texto = `${seg(ofs + t)} / ${soBloco ? "~" + seg(T) : fim ? seg(fim) : "--:--"}`;
  const largura = pct(soBloco ? t : ofs + t, soBloco ? dur || 1 : fim || 1);

  return (
    <div className="pd-player">
      <div className="mini-169 pd-quadro" style={!src && capa ? { backgroundImage: `url("${capa}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        {src && <video ref={videoRef} className="pd-video" src={src} preload="metadata" playsInline
          onTimeUpdate={mostrar} onPlay={mostrar} onPause={mostrar} onLoadedMetadata={mostrar} />}
        <span className="selo pd-tag">{tag}</span>
        {!src && <p className="pd-msg">{msg}</p>}
      </div>
      <div className="pd-ctrl">
        <button type="button" className="bt bt-icone bt-pequeno" data-fn="pr_zoom" aria-label="Tocar ou pausar" title={src ? "Tocar ou pausar" : msg}
          disabled={!src} onClick={tocar}>{tocando ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}</button>
        <span className="pd-tempo">{texto}</span>
        <div className="progresso pd-trilho" role="slider" tabIndex={src ? 0 : -1} aria-label="Posição do vídeo" aria-valuemin={0}
          aria-valuemax={Math.round(fim || 0)} aria-valuenow={Math.round(ofs + t)} aria-valuetext={texto} onClick={pular} onKeyDown={tecla}>
          <span style={{ "--p": largura }} />
        </div>
      </div>
    </div>
  );
}

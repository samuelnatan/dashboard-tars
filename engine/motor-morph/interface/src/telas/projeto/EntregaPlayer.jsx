// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { seg } from "./comum.js";
import { arq, caminhoVideo, tempoTotal, tituloDe } from "./dadosEntrega.js";

const pctDe = (a, T) => `${(Math.max(0, Math.min(1, T ? a / T : 0)) * 100).toFixed(3)}%`;

// o vídeo final de verdade, com os controles do protótipo
export default function EntregaPlayer({ p, id, marcas }) {
  const avisar = useAvisar();
  const video = useRef(null);
  const caixa = useRef(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [mudo, setMudo] = useState(false);
  const src = p.video ? arq(id, caminhoVideo(p)) : null;
  const T = dur || tempoTotal(p);
  useEffect(() => { setT(0); setDur(0); setTocando(false); }, [src]);

  const tocar = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(e => avisar(e.message || "Não deu para tocar o vídeo.", "erro"));
    else v.pause();
  };
  const pular = s => { const v = video.current; if (v && v.duration) v.currentTime = Math.max(0, Math.min(v.duration - 0.01, s)); };
  const naLinha = ev => { const r = ev.currentTarget.getBoundingClientRect(); pular((ev.clientX - r.left) / r.width * dur); };
  const teclaLinha = ev => {
    const passo = ev.shiftKey ? 1 : 5;
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); pular(t + (ev.key === "ArrowLeft" ? -passo : passo)); }
    else if (ev.key === "Home") { ev.preventDefault(); pular(0); }
    else if (ev.key === "End") { ev.preventDefault(); pular(dur); }
  };
  const telaCheia = () => {
    const el = caixa.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (el.requestFullscreen) el.requestFullscreen().catch(e => avisar(e.message || "O navegador não deixou abrir em tela cheia.", "erro"));
  };

  return (
    <section ref={caixa} className={"en-player tom-ambar" + (tocando ? " en-tocando" : "")} aria-label="Vídeo pronto">
      {src && (
        <video ref={video} className="en-video" src={src} preload="metadata" playsInline muted={mudo}
          onTimeUpdate={ev => setT(ev.currentTarget.currentTime)} onLoadedMetadata={ev => setDur(ev.currentTarget.duration || 0)}
          onPlay={() => setTocando(true)} onPause={() => setTocando(false)} onEnded={() => setTocando(false)} onClick={tocar} />
      )}
      <span className={"selo en-player-selo" + (p.video ? " selo-ok" : " selo-breve")}>
        {p.video && <span className="ponto" />}{p.video ? `Pronto · ${seg(T)}` : "Ainda sem vídeo"}
      </span>
      {!tocando && <span className="en-player-nome">{tituloDe(p)}</span>}
      {!src && <p className="en-player-msg">O vídeo final aparece aqui depois da montagem.</p>}
      {src && !tocando && (
        <button type="button" className="en-player-play" aria-label="Assistir" onClick={tocar}><Play className="ico" /></button>
      )}
      <div className="en-player-barra">
        <button type="button" className="bt bt-icone bt-pequeno" aria-label="Tocar ou pausar" title={src ? "Tocar ou pausar" : "O vídeo final aparece aqui depois da montagem."}
          onClick={tocar} disabled={!src}>{tocando ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}</button>
        <span className="en-player-tempo">{seg(t)} / {T ? seg(T) : "--:--"}</span>
        <div className="en-linha-tempo" role="slider" tabIndex={src ? 0 : -1} aria-label="Linha do tempo" aria-disabled={!src}
          aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(t)} aria-valuetext={`${seg(t)} de ${seg(T)}`}
          onClick={src ? naLinha : undefined} onKeyDown={src ? teclaLinha : undefined}>
          <span className="progresso"><span style={{ "--p": pctDe(t, dur || T) }} /></span>
          {(marcas || []).map((m, i) => (
            <button key={i} type="button" className="en-marca" tabIndex={-1} aria-hidden="true" style={{ "--x": pctDe(m.t, T) }} title={m.titulo}
              onClick={ev => { ev.stopPropagation(); pular(m.t); }} />
          ))}
        </div>
        <button type="button" className="bt bt-icone bt-pequeno" aria-pressed={mudo} aria-label={mudo ? "Ligar o som" : "Tirar o som"}
          title={mudo ? "Ligar o som" : "Tirar o som"} onClick={() => setMudo(m => !m)} disabled={!src}>
          {mudo ? <VolumeX className="ico ico-p" /> : <Volume2 className="ico ico-p" />}
        </button>
        <button type="button" className="bt bt-icone bt-pequeno" aria-label="Tela cheia" title="Tela cheia" onClick={telaCheia} disabled={!src}>
          <Maximize2 className="ico ico-p" />
        </button>
      </div>
    </section>
  );
}

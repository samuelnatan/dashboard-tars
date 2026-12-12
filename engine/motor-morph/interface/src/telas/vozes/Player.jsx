// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { mmss } from "./comum.js";

// tocador do último áudio: a barra é a posição real do arquivo (não há desenho da onda vindo do servidor)
export default function Player({ url }) {
  const avisar = useAvisar();
  const ref = useRef(null);
  const [t, setT] = useState(0);
  const [d, setD] = useState(0);
  const [toca, setToca] = useState(false);
  const alternar = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) a.play().catch(e => avisar(e.message, "erro"));
    else a.pause();
  };
  const pct = d ? Math.min(100, (t / d) * 100) : 0;
  return (
    <div className="player">
      <audio ref={ref} src={url} preload="metadata" onTimeUpdate={e => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={e => setD(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onPlay={() => setToca(true)} onPause={() => setToca(false)} onEnded={() => setToca(false)} />
      <button type="button" className="player-play" onClick={alternar} aria-label={toca ? "Pausar" : "Tocar"} title={toca ? "Pausar" : "Tocar"}>
        {toca ? <Pause className="ico" /> : <Play className="ico" />}
      </button>
      <div className="player-meio">
        <input type="range" className="faixa" min="0" max={d || 0} step="0.1" value={Math.min(t, d || 0)} disabled={!d} style={{ "--v": pct + "%" }}
          aria-label="Posição no áudio" aria-valuetext={`${mmss(t)} de ${mmss(d)}`}
          onChange={e => { const x = +e.target.value; if (ref.current) ref.current.currentTime = x; setT(x); }} />
        <span className="player-tempo">{mmss(t)} / {mmss(d)}</span>
      </div>
    </div>
  );
}

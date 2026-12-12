// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Clock, FastForward, LayoutGrid, Maximize2, Pause, Play, Rewind, Scan, Volume2, VolumeX } from "lucide-react";
import { tc } from "./dados.js";

// prévia leve no navegador (corte seco, sem efeitos); o vídeo de verdade é gravado pelo motor na placa
export default function Previa({ x }) {
  const { videoRef, audioRef, quadroRef, semImagem, agulha, agRef, qps, total, tocando, alternar, irPara, cena, legenda, seg, setSeg, destaque, abrir, avisar } = x;
  const [mudo, setMudo] = useState(false);
  const pct = total ? Math.min(100, (agulha / total) * 100) : 0;
  const cheia = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(er => avisar(er.message, "erro"));
    else if (quadroRef.current) quadroRef.current.requestFullscreen().catch(er => avisar(er.message, "erro"));
  };
  const silenciar = () => { const n = !mudo; setMudo(n); if (audioRef.current) audioRef.current.muted = n; };
  return (
    <div className="cartao player">
      <div className={"palco" + (seg ? " com-area" : "")}>
        <div className="quadro" ref={quadroRef}>
          <video ref={videoRef} className="lt-video" muted playsInline preload="auto" />
          <audio ref={audioRef} preload="auto" />
          {semImagem && <div className="lt-preto">sem imagem neste ponto</div>}
          {cena && <span className="quadro-cena" title={cena}>{cena}</span>}
          <span className="quadro-selo">prévia aproximada</span>
          {legenda && <p className="quadro-legenda">{legenda}</p>}
          <div className="area-segura" aria-hidden="true" />
          {destaque > 0 && <span key={destaque} className="lt-destaque" aria-hidden="true" />}
        </div>
      </div>
      <div className="controles">
        <button type="button" className="bt-play" onClick={alternar} aria-label={tocando ? "Pausar (Espaço)" : "Tocar (Espaço)"} title="Tocar ou pausar (Espaço)">
          {tocando ? <Pause className="ico" /> : <Play className="ico" />}
        </button>
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => irPara(agRef.current - 5 * qps)} aria-label="Voltar 5 segundos" title="Voltar 5 s"><Rewind className="ico ico-p" /></button>
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => irPara(agRef.current + 5 * qps)} aria-label="Avançar 5 segundos" title="Avançar 5 s"><FastForward className="ico ico-p" /></button>
        <span className="tempo" title="minutos:segundos.quadro" role="timer"><strong>{tc(agulha, qps)}</strong> / {tc(total, qps)}</span>
        <span className="progresso destaque" aria-hidden="true"><span style={{ "--p": pct + "%" }} /></span>
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={silenciar} aria-pressed={mudo}
          aria-label={mudo ? "Ligar o som da prévia" : "Silenciar a prévia"} title={mudo ? "Ligar o som da prévia" : "Silenciar a prévia"}>
          {mudo ? <VolumeX className="ico ico-p" /> : <Volume2 className="ico ico-p" />}
        </button>
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={cheia} aria-label="Prévia em tela cheia" title="Prévia em tela cheia" data-fn="li_tela_cheia">
          <Maximize2 className="ico ico-p" />
        </button>
      </div>
      <div className="chips conferir" role="group" aria-label="Conferir">
        <button type="button" className="chip" data-fn="li_previa" onClick={() => abrir({ tipo: "previa", quadro: Math.round(agRef.current) })}
          title="O motor grava 10 s em volta da agulha com as suas edições (na placa, em tamanho pequeno). Música e efeitos só entram na gravação inteira">
          <Clock className="ico" />Prévia de 10 s (na placa)
        </button>
        <button type="button" className="chip" data-fn="li_area_segura" aria-pressed={seg} onClick={() => setSeg(!seg)} title="Faixa da legenda e bordas">
          <Scan className="ico" />Mostrar a área segura
        </button>
        <button type="button" className="chip" data-fn="li_ver_quadros" onClick={() => abrir({ tipo: "quadros" })} title="O motor tira 8 quadros do vídeo editado (na placa) para conferir">
          <LayoutGrid className="ico" />Ver quadros (na placa)
        </button>
      </div>
    </div>
  );
}

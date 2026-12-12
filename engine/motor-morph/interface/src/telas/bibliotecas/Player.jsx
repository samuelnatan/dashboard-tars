// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AudioWaveform, Music, Pause, Play, SkipBack, SkipForward, Upload, Video, Volume2 } from "lucide-react";
import { tempo } from "./dados.js";

const TIPO = { efeito: "Efeito", seu: "Som seu", musica: "Sua música" };
const TOM = { efeito: "tom-ambar", seu: "tom-roxo", musica: "tom-noite" };
const ICO = { efeito: AudioWaveform, seu: Upload, musica: Music };

export default function Player({ t, temAnterior, temProximo, aoAnterior, aoProximo, aoUsar }) {
  const it = t.atual;
  const criando = !!it && t.criando === it.chave;
  const Ico = (it && ICO[it.tipo]) || Music;
  const meta = !it ? "Escolha um som na lista para ouvir" : criando ? "Criando na placa de vídeo…" : [TIPO[it.tipo], it.clima || it.uso].filter(Boolean).join(" · ");
  const total = t.total || 0;
  const ocupado = !!t.criando;
  return (
    <section className="sn-player" aria-label="Player">
      <div className="sn-pl-faixa">
        <span className={"sn-pl-capa " + ((it && TOM[it.tipo]) || "tom-roxo")}><Ico className="ico" /></span>
        <div className="sn-pl-texto">
          <p className="sn-pl-nome">{it ? it.nome : "Nada tocando"}</p>
          <p className="texto-p" role="status" aria-live="polite">{meta}</p>
        </div>
      </div>

      <div className="sn-pl-centro">
        <div className="sn-pl-controles">
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={aoAnterior} disabled={!it || ocupado || (!temAnterior && t.tempo <= 3)} aria-label="Anterior" title="Anterior">
            <SkipBack className="ico ico-p" />
          </button>
          <button type="button" className="bt-enviar" onClick={t.alternar} disabled={!it || ocupado} aria-label={t.tocando ? "Pausar" : "Ouvir"} title={t.tocando ? "Pausar" : "Ouvir"}>
            {t.tocando ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}
          </button>
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={aoProximo} disabled={!temProximo || ocupado} aria-label="Próximo" title="Próximo">
            <SkipForward className="ico ico-p" />
          </button>
        </div>
        <div className="sn-pl-tempo">
          <span>{tempo(t.tempo)}</span>
          <input type="range" className="sn-alcance" min={0} max={total} step={0.1} value={Math.min(t.tempo, total)} disabled={!total}
            onChange={ev => t.buscar(Number(ev.target.value))} aria-label="Posição" aria-valuetext={tempo(t.tempo)} />
          <span>{total ? tempo(total) : "—"}</span>
        </div>
      </div>

      <div className="sn-pl-dir">
        <label className="sn-volume">
          <Volume2 className="ico ico-p" />
          <input type="range" className="sn-alcance" min={0} max={1} step={0.05} value={t.volume} onChange={ev => t.setVolume(Number(ev.target.value))}
            aria-label="Volume" aria-valuetext={Math.round(t.volume * 100) + "%"} />
        </label>
        {it && it.tipo === "seu" ? (
          <button type="button" className="bt bt-pequeno" onClick={() => aoUsar(it)}><Video className="ico ico-p" />Usar num projeto</button>
        ) : (
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Escolher como música de fundo ou efeito de um vídeo">
            <Video className="ico ico-p" />Usar num vídeo<span className="selo selo-breve">em breve</span>
          </button>
        )}
      </div>
    </section>
  );
}

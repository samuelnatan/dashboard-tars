// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AudioLines, Keyboard, Locate, Magnet, MousePointer2, MoveHorizontal, Plus, Scissors, ZoomIn, ZoomOut } from "lucide-react";
import { PPQ_MAX, tc } from "./dados.js";

const MODOS = [["sel", "Selecionar e mover", "V", MousePointer2, "Selecionar e mover (V)"], ["lamina", "Lâmina", "B", Scissors, "Lâmina: clique no clipe para cortar ali (B)"]];

// cabeçalho da linha do tempo: agulha, ferramentas, trilha nova, atalhos e zoom
export default function LtCab({ x, ferr, setFerr, ima, alternarIma, ppq, ppqMin, zoomPara, caber, irAgulha, novaTrilha, atalhos, onda, ondaIndo, pedirOnda }) {
  const min = ppqMin(), faixa = Math.log(Math.max(PPQ_MAX / min, 1.0001)), atual = ppq || min;
  const z = ppq ? Math.max(0, Math.min(100, Math.round((Math.log(ppq / min) / faixa) * 100))) : 0;
  const setas = ev => {
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(ev.key)) return;
    ev.preventDefault();
    const n = ferr === "sel" ? "lamina" : "sel";
    setFerr(n);
    const b = ev.currentTarget.querySelector(`[data-modo="${n}"]`);
    if (b) b.focus();
  };
  return (
    <div className="lt-cab">
      <span className="rotulo">Linha do tempo</span>
      <span className="tempo-agulha" title="minutos:segundos.quadro">{tc(x.agulha, x.qps)} / {tc(x.total, x.qps)}</span>
      <div className="lt-ferr">
        <div className="segmentos modos" role="radiogroup" aria-label="Ferramenta" data-fn="li_selecionar_cortar" onKeyDown={setas}>
          {MODOS.map(([k, n, t, I, dica]) => (
            <button key={k} type="button" role="radio" data-modo={k} aria-checked={ferr === k} tabIndex={ferr === k ? 0 : -1}
              className={ferr === k ? "ativo" : ""} title={dica} onClick={() => setFerr(k)}>
              <I className="ico" />{n}<span className="tecla" aria-hidden="true">{t}</span>
            </button>
          ))}
        </div>
        <button type="button" className="chip" data-fn="li_selecionar_cortar" aria-pressed={ima} onClick={alternarIma}
          title="Ímã: gruda na agulha, nas bordas e nos marcadores (S)"><Magnet className="ico" />Ímã<span className="tecla" aria-hidden="true">S</span></button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={irAgulha}><Locate className="ico ico-p" />Ir para a agulha</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_trilhas" onClick={novaTrilha} disabled={!x.ed}
          title={x.ed ? "Nova trilha" : "Edita depois da primeira montagem"}><Plus className="ico ico-p" />Nova trilha</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_atalhos" onClick={atalhos} title="Atalhos da linha do tempo (?)">
          <Keyboard className="ico ico-p" />Atalhos
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={pedirOnda} disabled={ondaIndo || !!onda} aria-pressed={!!onda}
          title="Desenha a forma de onda da narração dentro dos clipes de voz (calculada na placa, uma vez por narração)">
          <AudioLines className="ico ico-p" />{onda ? "Forma de onda pronta" : ondaIndo ? "Calculando…" : "Forma de onda (na placa)"}
        </button>
      </div>
      <div className="zoom">
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => zoomPara(atual / 1.5)} aria-label="Afastar a régua" title="Afastar (Ctrl+−)">
          <ZoomOut className="ico ico-p" />
        </button>
        <input type="range" className="deslizador" min="0" max="100" value={z} aria-label="Zoom da régua" data-fn="li_caber_zoom"
          onChange={ev => zoomPara(min * Math.pow(PPQ_MAX / min, +ev.target.value / 100))} />
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => zoomPara(atual * 1.5)} aria-label="Aproximar a régua" title="Aproximar (Ctrl+=)">
          <ZoomIn className="ico ico-p" />
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_caber_zoom" onClick={caber} title="Caber tudo (Shift+Z)">
          <MoveHorizontal className="ico ico-p" />Caber tudo
        </button>
      </div>
    </div>
  );
}

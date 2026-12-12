// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Dices, Mic, RefreshCw, Repeat, X } from "lucide-react";
import DoisToques from "./DoisToques.jsx";
import { tc } from "./dados.js";

// um motion do bloco: trocar, sortear ou tirar (só a cena dele é refeita na placa)
export function PropsMotion({ x, m }) {
  const { e, qps, ed, peca } = x;
  const cabem = ((e.pecas || {}).modelos || []).filter(y => (y.cabe || []).includes(m.i) && y.id !== m.modelo);
  const [modelo, setModelo] = useState(cabem[0] ? cabem[0].id : "");
  const des = !ed;
  return (
    <div className="props-corpo" data-fn="li_motion_peca">
      <div className="props-cab">
        <span className="props-mini lt-mini-mot" />
        <div className="linha-texto">
          <div className="linha-titulo">Motion {m.i + 1}</div>
          <div className="linha-meta">{m.modelo}{m.texto ? " · " + m.texto : ""}</div>
        </div>
      </div>
      <dl className="lt-dados"><div><dt>Tempo</dt><dd>{tc(m.de, qps)} → {tc(m.ate, qps)} · cena {m.cena + 1}</dd></div></dl>
      <label className="prop"><span className="rotulo">Trocar por</span>
        <select className="campo campo-p" value={modelo} onChange={ev => setModelo(ev.target.value)} disabled={des || !cabem.length}>
          {cabem.map(y => <option key={y.id} value={y.id} title={y.nome}>{y.id} · {y.nome}</option>)}
        </select>
      </label>
      {!cabem.length && <p className="texto-p">Nenhum outro motion cabe nesta cena.</p>}
      <p className="texto-p">Só a cena dele é refeita e o vídeo é regravado por partes (o resto fica como está).</p>
      <div className="acoes-peca">
        <DoisToques data-fn="li_motion_peca" disabled={des || !modelo} sim="Sim, trocar na placa" pergunta="Trocar este motion? Só a cena dele é refeita na placa."
          aoConfirmar={() => peca({ acao: "motion", i: m.i, modelo })}><Repeat className="ico ico-p" />Trocar</DoisToques>
        <DoisToques data-fn="li_motion_peca" disabled={des} sim="Sim, sortear na placa" pergunta="Sortear outro motion? Só a cena dele é refeita na placa."
          aoConfirmar={() => peca({ acao: "motion", i: m.i, sortear: true })}><Dices className="ico ico-p" />Sortear</DoisToques>
        <DoisToques data-fn="li_motion_peca" disabled={des} sim="Sim, tirar o motion" pergunta="Tirar este motion? Só a cena dele é refeita."
          aoConfirmar={() => peca({ acao: "motion", i: m.i, remover: true })}><X className="ico ico-p" />Tirar o motion</DoisToques>
      </div>
    </div>
  );
}

// um bloco inteiro: regerar só a voz ou recriar o bloco a partir de uma etapa
export function PropsBloco({ x, b }) {
  const { e, qps, ed, sel, soVoz, abrir } = x;
  const pc = e.pecas || {};
  const nMot = (pc.motions || []).filter(m => m.de >= b.de && m.de < b.ate).length;
  return (
    <div className="props-corpo">
      <div className="props-cab">
        <div className="linha-texto">
          <div className="linha-titulo">Bloco {b.k}{b.estimado ? " (tempo estimado)" : ""}</div>
          <div className="linha-meta">{tc(b.de, qps)} → {tc(b.ate, qps)} · {Math.round((b.ate - b.de) / qps)} s</div>
        </div>
      </div>
      <dl className="lt-dados">
        {b.ideia && <div><dt>Ideia</dt><dd>{b.ideia}</dd></div>}
        <div><dt>Peças</dt><dd>{sel.size} clipe(s) · {nMot} motion(s)</dd></div>
      </dl>
      <p className="texto-p">A direção divide o roteiro por ideia (o tamanho varia; a narração nunca quebra no meio). Clique numa mídia, num motion ou na voz para trocar só aquela peça.</p>
      <div className="acoes-peca">
        <DoisToques data-fn="li_regerar_voz" disabled={!ed || !pc.so_voz} sim="Sim, regerar a voz" aoConfirmar={() => soVoz(b.k)}
          pergunta={`Regerar só a voz do bloco ${b.k}? As imagens e o motion ficam; só o tempo das cenas acompanha a fala nova. Usa a placa de vídeo.`}
          title={pc.so_voz ? "Narra o bloco de novo (engasgo, pronúncia) e mantém as imagens e o motion" : "Chega com a produção em blocos (refazer só o áudio do bloco)"}>
          <Mic className="ico ico-p" />Regerar só a voz
        </DoisToques>
        <button type="button" className="bt bt-pequeno" data-fn="li_recriar_bloco" disabled={!ed} onClick={() => abrir({ tipo: "bloco", b: b.k })}
          title="Refaz este bloco pelo MOTOR MORPH, a partir da etapa que você escolher"><RefreshCw className="ico ico-p" />Recriar o bloco inteiro</button>
      </div>
    </div>
  );
}

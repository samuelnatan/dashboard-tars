// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { folhaDe, sugerirEstilos } from "./dados.js";

// estilos de motion sugeridos: a comparação roda na placa de vídeo, por isso só com o clique
export default function EstilosMotion({ id, p, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const m = (p.entrada || {}).motion || {};
  const sel = m.estilos && m.estilos.length ? m.estilos : m.estilo ? [m.estilo] : [];
  const [sug, setSug] = useState(null);
  const [sugErro, setSugErro] = useState("");
  const [pedindo, setPedindo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const pedir = async forcar => {
    setPedindo(true);
    try {
      const r = (await sugerirEstilos(id, forcar)).sugestoes;
      if (Array.isArray(r)) { setSug(r); setSugErro(""); } else { setSug(null); setSugErro((r && r.erro) || "Sem sugestões agora."); }
    } catch (er) { avisar(er.message, "erro"); }
    finally { setPedindo(false); }
  };
  const alternar = async eid => {
    const novo = sel.includes(eid) ? sel.filter(x => x !== eid) : [...sel, eid];
    setSalvando(true);
    try { await configurar(id, { motion: { ...m, estilo: novo[0] || null, estilos: novo } }); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setSalvando(false); }
  };

  return (
    <div className="dv-cg">
      <span className="rotulo">Estilos de motion sugeridos</span>
      <p className="texto-p">10 estilos variados, comparados com o tema e o roteiro na placa de vídeo, sem gastar IA.</p>
      {sugErro && <p className="texto-p dica-erro" role="alert">{sugErro}</p>}
      {sug && (
        <div className="dv-sug">
          {sug.map(x => {
            const k = sel.indexOf(x.id);
            return (
              <button key={x.id} type="button" className="dv-est" aria-pressed={k >= 0} title={x.tecnica} disabled={salvando || bloqueado} onClick={() => alternar(x.id)}>
                <img src={folhaDe(x.id)} alt="" loading="lazy" />
                {k >= 0 && <i className="dv-ordem">{k + 1}</i>}
                <b>{x.nome}</b><span className="texto-p">{x.porque}</span>
              </button>
            );
          })}
        </div>
      )}
      {sug && <p className="texto-p" role="status">{sel.length > 1 ? `${sel.length} estilos escolhidos: eles revezam por bloco do vídeo, na troca de parágrafo (blocos de pelo menos 45 s; num vídeo curto, menores, para todos entrarem).`
        : sel.length ? "Um estilo escolhido. Marque mais de um para revezar por bloco." : "Clique para escolher um ou vários estilos."}</p>}
      <div className="fila">
        <button type="button" className="bt bt-pequeno" onClick={() => pedir(!!sug)} disabled={pedindo}>
          <Sparkles className="ico ico-p" />{pedindo ? "Comparando na placa de vídeo…" : sug ? "Sugerir de novo" : "Sugerir estilos (placa de vídeo)"}</button>
      </div>
    </div>
  );
}

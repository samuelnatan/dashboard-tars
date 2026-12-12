// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Captions, ChevronDown, ChevronRight, Eye, Film, Layers, Lock, Mic, MoreHorizontal, Music, Sparkles, Volume2 } from "lucide-react";
import { altura, seqDe } from "./dados.js";

// campo de renomear: Enter ou sair grava, Esc desiste
function CampoNome({ t, aoRenomear, fechar }) {
  const [v, setV] = useState(t.nome);
  const feito = useRef(false);
  const fim = salvar => {
    if (feito.current) return;
    feito.current = true;
    fechar();
    const n = v.trim();
    if (salvar && n && n !== t.nome) aoRenomear(t.id, n);
  };
  return (
    <input className="campo lt-nome-in" value={v} autoFocus aria-label={`Novo nome da trilha ${t.nome}`} onFocus={ev => ev.target.select()}
      onChange={ev => setV(ev.target.value)} onBlur={() => fim(true)}
      onKeyDown={ev => {
        if (ev.key === "Enter") { ev.preventDefault(); fim(true); }
        else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fim(false); }
      }} />
  );
}

function NomeTrilha({ t, ap, alt, ed, editando, setRenomeando, aberto, aoTrilha, aoRenomear, aoMenu }) {
  const Ico = t.tipo === "video" ? Film : t.tipo === "audio" ? (t.papel === "fala" ? Mic : Music) : Layers;
  const ics = [
    t.tipo !== "audio" && ["escondida", Eye, "Esconder a trilha"],
    t.tipo !== "video" && ["muda", Volume2, "Deixar a trilha muda"],
    ["trancada", Lock, "Trancar a trilha"],
    ["recolhida", t.recolhida ? ChevronRight : ChevronDown, "Recolher a trilha"]
  ].filter(Boolean);
  return (
    <div className={"faixa-nome" + (t.recolhida ? " lt-recolhida" : "")} style={{ "--h": altura(t, alt) + "px" }}>
      <Ico className="ico" aria-hidden="true" />
      {ap && <span className="lt-ap" aria-hidden="true">{ap}</span>}
      {editando ? <CampoNome t={t} aoRenomear={aoRenomear} fechar={() => setRenomeando(null)} />
        : <span className="nome" title={ed ? "Clique duas vezes para renomear" : t.nome} onDoubleClick={() => ed && setRenomeando(t.id)}>{t.nome}</span>}
      {ics.map(([a, I, n]) => (
        <button key={a} type="button" className="lt-ic" aria-pressed={!!t[a]} aria-label={`${n}: ${t.nome}`} title={n} disabled={!ed} onClick={() => aoTrilha(t.id, a)}>
          <I className="ico" />
        </button>
      ))}
      <button type="button" className="bt-trilha" data-fn="li_trilha_papel" aria-haspopup="menu" aria-expanded={aberto}
        aria-label={`Mais (renomear, ordem, papel, apagar): ${t.nome}`} title="Mais (renomear, ordem, papel, apagar)" onClick={ev => aoMenu(t, ev.currentTarget)}>
        <MoreHorizontal className="ico" />
      </button>
    </div>
  );
}

// coluna dos nomes: as mesmas linhas, na mesma altura, que as pistas
export default function Nomes({ e, alt, leg, ed, renomeando, setRenomeando, menuAberto, aoTrilha, aoRenomear, aoMenu }) {
  const seq = seqDe(e), pc = e.pecas || {}, ap = e.apelidos || {};
  return (
    <div className="lt-nomes">
      <div className="regua-canto"><span className="texto-p reticencias">{seq.nome}</span></div>
      {(pc.blocos || []).length > 0 && (
        <div className="faixa-nome" style={{ "--h": "26px" }} title="A direção divide o roteiro por ideia"><Layers className="ico" aria-hidden="true" /><span className="nome">Blocos</span></div>
      )}
      {(pc.motions || []).length > 0 && (
        <div className="faixa-nome" style={{ "--h": alt - 8 + "px" }}><Sparkles className="ico" aria-hidden="true" /><span className="nome">Motion</span></div>
      )}
      {seq.trilhas.map(t => (
        <NomeTrilha key={t.id} t={t} ap={ap[t.id]} alt={alt} ed={ed} editando={renomeando === t.id} setRenomeando={setRenomeando}
          aberto={menuAberto === t.id} aoTrilha={aoTrilha} aoRenomear={aoRenomear} aoMenu={aoMenu} />
      ))}
      {leg && (
        <div className="faixa-nome" style={{ "--h": "24px" }} title="Recalculada das palavras que sobraram depois dos cortes">
          <Captions className="ico" aria-hidden="true" /><span className="nome">Legenda</span><span className="selo selo-breve">auto</span>
        </div>
      )}
    </div>
  );
}

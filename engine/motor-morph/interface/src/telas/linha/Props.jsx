// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Camera, Crosshair, Mic, Minus, Play, Plus, RefreshCw, Repeat, Sparkles, Trash2, Volume2 } from "lucide-react";
import DoisToques from "./DoisToques.jsx";
import { EST_TXT, VELS, arq, fonteDe, midiaDe, pronto, tc, virgula } from "./dados.js";
import { aparar } from "./regras.js";
import { PropsBloco, PropsMotion } from "./PropsPeca.jsx";
import PedidoCena from "./PedidoCena.jsx";

const TIPO_MIDIA = m => (m.tipo === "ia" ? "imagem gerada" : m.tipo === "motion" ? "motion inteiro" : m.meio === "video" ? "vídeo de banco" : "imagem de banco");

// campo que grava ao sair dele ou com Enter (um passo de desfazer por mudança)
function CampoSalva({ valor, aoSalvar, ...resto }) {
  const [v, setV] = useState(String(valor ?? ""));
  const [base, setBase] = useState(valor);
  if (valor !== base) { setBase(valor); setV(String(valor ?? "")); }
  const salvar = () => { if (v !== String(valor ?? "")) aoSalvar(v); };
  return <input {...resto} value={v} onChange={ev => setV(ev.target.value)} onBlur={salvar} onKeyDown={ev => { if (ev.key === "Enter") ev.currentTarget.blur(); }} />;
}

// arrastar o controle de volume = 1 passo (manda ao soltar)
function Volume({ valor, des, aoSalvar }) {
  const [v, setV] = useState(valor);
  const [base, setBase] = useState(valor);
  if (valor !== base) { setBase(valor); setV(valor); }
  const soltar = () => { if (+v !== valor) aoSalvar(+v); };
  return (
    <div className="vol">
      <Volume2 className="ico ico-p texto-2" />
      <input type="range" className="deslizador" min="0" max="2" step="0.05" value={v} disabled={des} aria-label="Volume do clipe"
        onChange={ev => setV(ev.target.value)} onPointerUp={soltar} onKeyUp={soltar} onBlur={soltar} />
      <output>{Math.round(v * 100)}%</output>
    </div>
  );
}

function PropsClipe({ x, cs, c }) {
  const { id, e, seq, qps, ed, op, peca, soVoz, abrir, setAba } = x;
  const o = c.origem || {}, tr = seq.trilhas.find(t => t.id === c.trilha) || {}, varios = cs.length > 1, des = !ed || !pronto(c);
  const pc = e.pecas || {}, mi = midiaDe(c, tr, e), m = o.cena != null ? (pc.midias || {})[o.cena] || {} : null;
  const editar = (campo, v) => op("editar", { clipe: varios ? cs.map(y => y.id) : c.id, [campo]: v });
  const vi = VELS.indexOf(c.velocidade) < 0 ? VELS.indexOf(1) : VELS.indexOf(c.velocidade);
  const durar = dir => {
    const viz = seq.clipes.filter(y => y.trilha === c.trilha && y.id !== c.id);
    const r = aparar(c, "dir", c.inicio + c.dur + dir * Math.round(qps / 2), viz, fonteDe(c, e.documento));
    if (r.dur !== c.dur) op("aparar", { clipe: c.id, lado: "dir", quadro: r.inicio + r.dur });
  };
  const mini = mi && (mi.minis || [])[0];
  return (
    <>
      <div className="props-corpo" data-fn="li_propriedades">
        <div className="props-cab">
          <span className="props-mini">{mini && <img src={arq(id, mini)} alt="" />}</span>
          <div className="linha-texto">
            <div className="fila-min">
              <span className="linha-titulo">{varios ? `${cs.length} clipes selecionados` : c.nome || c.id}</span>
              {!pronto(c) && <span className="selo selo-mudou">{EST_TXT[c.estado] || c.estado}</span>}
            </div>
            <div className="linha-meta">{tc(c.inicio, qps)} → {tc(c.inicio + c.dur, qps)} · {virgula(c.dur / qps, 2)} s</div>
          </div>
        </div>
        {!varios && o.cena != null && (
          // logo no topo: é o jeito mais direto de mudar a cena (a IA propõe, você confirma)
          <PedidoCena key={o.cena} data-fn="li_pedido_cena" id={id} n={o.cena} desligado={des} avisar={x.avisar} aoFeito={f => x.regravar(f + ".")} />
        )}
        {!varios && (
          <>
            <label className="prop"><span className="rotulo">Nome</span>
              <CampoSalva className="campo campo-p" valor={c.nome || ""} disabled={des} aoSalvar={v => editar("nome", v)} /></label>
            <dl className="lt-dados">
              <div><dt>Fonte</dt><dd>{(e.documento.acervo[c.midia] || {}).caminho || "—"} · entra em {tc(c.entrada, qps)}</dd></div>
              {(o.cena != null || o.bloco) && <div><dt>Veio de</dt><dd>{[o.cena != null && `cena ${o.cena + 1}`, o.bloco && `bloco ${o.bloco}`, o.motion && "motion"].filter(Boolean).join(" · ")}</dd></div>}
              {m && <div><dt>Mídia</dt><dd>{TIPO_MIDIA(m)}{m.provedor ? " · " + m.provedor : ""}</dd></div>}
            </dl>
            <div className="prop">
              <div className="prop-cab"><span className="rotulo">Duração</span><span className="texto-p">puxa a borda do fim, meio segundo</span></div>
              <div className="passo">
                <button type="button" disabled={des} onClick={() => durar(-1)} aria-label="Diminuir meio segundo"><Minus className="ico ico-p" /></button>
                <output>{virgula(c.dur / qps)} s</output>
                <button type="button" disabled={des} onClick={() => durar(1)} aria-label="Aumentar meio segundo"><Plus className="ico ico-p" /></button>
              </div>
            </div>
            <div className="prop">
              <div className="prop-cab"><span className="rotulo">Velocidade</span><span className="texto-p">teclas [ e ]</span></div>
              <div className="passo">
                <button type="button" disabled={des || vi <= 0} onClick={() => editar("velocidade", VELS[vi - 1])} aria-label="Mais devagar"><Minus className="ico ico-p" /></button>
                <output>{String(c.velocidade).replace(".", ",")}×</output>
                <button type="button" disabled={des || vi >= VELS.length - 1} onClick={() => editar("velocidade", VELS[vi + 1])} aria-label="Mais rápido"><Plus className="ico ico-p" /></button>
              </div>
            </div>
          </>
        )}
        {(tr.tipo === "audio" || varios) && (
          <div className="prop"><div className="prop-cab"><span className="rotulo">Volume</span></div><Volume valor={c.volume} des={des} aoSalvar={v => editar("volume", v)} /></div>
        )}
        {!varios && (
          <div className="prop">
            <div className="prop-cab"><span className="rotulo">Entrada / saída suave</span><span className="texto-p">em quadros</span></div>
            <div className="lt-opcoes">
              <label className="lt-opcao"><span>Entrada</span><CampoSalva type="number" min="0" className="campo campo-p campo-num" valor={c.fade_in} disabled={des} aoSalvar={v => editar("fade_in", Number(v))} /></label>
              <label className="lt-opcao"><span>Saída</span><CampoSalva type="number" min="0" className="campo campo-p campo-num" valor={c.fade_out} disabled={des} aoSalvar={v => editar("fade_out", Number(v))} /></label>
            </div>
          </div>
        )}
        <div className="prop">
          <div className="prop-cab"><span className="rotulo">Câmera</span><span className="selo selo-breve">em breve</span></div>
          <div className="lt-opcoes" role="group" aria-label="Câmera">
            <button type="button" className="lt-opcao" disabled aria-disabled="true"><Crosshair className="ico" /><span>Estática</span></button>
            <button type="button" className="lt-opcao" disabled aria-disabled="true"><Camera className="ico" /><span>Câmera 2.5D</span></button>
          </div>
        </div>
        {!varios && (o.bloco || o.cena != null) && (
          <div className="prop">
            <div className="prop-cab"><span className="rotulo">Refazer esta peça</span></div>
            <div className="acoes-peca">
              {o.bloco && tr.papel === "fala" && (
                <DoisToques data-fn="li_regerar_voz" disabled={des || !pc.so_voz} sim="Sim, regerar a voz" aoConfirmar={() => soVoz(o.bloco)}
                  pergunta={`Regerar só a voz do bloco ${o.bloco}? As imagens e o motion ficam; só o tempo das cenas acompanha a fala nova. Usa a placa de vídeo.`}
                  title={pc.so_voz ? "Narra o bloco de novo e mantém as imagens e o motion" : "Chega com a produção em blocos (refazer só o áudio do bloco)"}>
                  <Mic className="ico ico-p" />Regerar só a voz
                </DoisToques>
              )}
              {o.bloco && (
                <button type="button" className="bt bt-pequeno" data-fn="li_recriar_bloco" disabled={des} onClick={() => abrir({ tipo: "bloco", b: o.bloco })}
                  title="Refaz este bloco pelo MOTOR MORPH, a partir da etapa que você escolher"><RefreshCw className="ico ico-p" />Refazer o bloco {o.bloco}</button>
              )}
              {o.cena != null && (
                <DoisToques data-fn="li_regerar_cena" disabled={des || !m.pode_regerar} sim="Sim, regerar na placa"
                  pergunta={`Regerar a mídia da cena ${o.cena + 1}? A IA escolhe outra e só esta cena é refeita na placa.`}
                  aoConfirmar={() => peca({ acao: "regerar_midia", cena: o.cena })}
                  title={m.pode_regerar ? "A IA escolhe outra sozinha e regrava só esta cena" : "Cena de motion inteiro: troque o motion"}>
                  <Sparkles className="ico ico-p" />Regerar a cena
                </DoisToques>
              )}
              <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Renderiza na placa só esta cena">
                <Play className="ico ico-p" />Gerar prévia desta cena<span className="selo selo-breve">em breve</span>
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="props-pe">
        {!varios && o.cena != null && (
          <button type="button" className="bt bt-pequeno" data-fn="li_trocar_midia" disabled={des} onClick={() => setAba("acervo")}
            title="Você escolhe: busca nos bancos ou um arquivo seu"><Repeat className="ico ico-p" />Trocar</button>
        )}
        <button type="button" className="bt bt-pequeno bt-apagar" disabled={des} onClick={() => op("apagar", { clipes: cs.map(y => y.id), fechar: false })}>
          <Trash2 className="ico ico-p" />Apagar
        </button>
        <button type="button" className="bt bt-pequeno bt-apagar" disabled={des} onClick={() => op("apagar", { clipes: cs.map(y => y.id), fechar: true })}
          title="Apaga e puxa o resto para trás (com a sincronia, a voz daquele trecho sai junto)"><Trash2 className="ico ico-p" />Apagar e fechar</button>
      </div>
    </>
  );
}

export default function Props({ x }) {
  const { e, seq, sel, prim, mot, bloco } = x;
  const pc = e.pecas || {};
  if (mot != null && (pc.motions || [])[mot]) return <PropsMotion key={"m" + mot} x={x} m={pc.motions[mot]} />;
  const b = bloco != null ? (pc.blocos || []).find(y => y.k === bloco) : null;
  if (b) return <PropsBloco key={"b" + bloco} x={x} b={b} />;
  const cs = [...sel].map(cid => seq.clipes.find(c => c.id === cid)).filter(Boolean);
  if (!cs.length) {
    return <div className="props-corpo"><p className="texto-p">Clique num clipe para ver e mudar. Arraste para mover, puxe a borda para aparar; botão direito abre o menu.</p></div>;
  }
  return <PropsClipe x={x} cs={cs} c={cs.find(y => y.id === prim) || cs[0]} />;
}

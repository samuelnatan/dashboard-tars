// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { Captions, Film, Music, RefreshCw } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { ATALHOS_BREVE, ATALHOS_TXT, DESDE, arq, linhaApi, reprovarBloco, tc } from "./dados.js";

// pedido na placa que só sai quando a pessoa abre a janela; o guarda evita pedir duas vezes no modo estrito
function useNaPlaca(pedir) {
  const [r, setR] = useState(null);
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  const fn = useRef(pedir), vivo = useRef(true), foi = useRef(false);
  const ir = useCallback(async () => {
    setIndo(true); setErro(""); setR(null);
    try { const d = await fn.current(); if (vivo.current) setR({ ...d, carimbo: Date.now() }); }
    catch (er) { if (vivo.current) setErro(er.message || String(er)); }
    finally { if (vivo.current) setIndo(false); }
  }, []);
  useEffect(() => {
    vivo.current = true;
    if (!foi.current) { foi.current = true; ir(); }
    return () => { vivo.current = false; };
  }, [ir]);
  return { r, erro, indo, ir };
}

function Estado({ indo, erro, ir, msg }) {
  if (indo) return <p className="texto-p" role="status">{msg}</p>;
  if (!erro) return null;
  return (
    <div className="proj-aviso erro" role="alert">
      <p>Não deu certo: {erro}</p>
      <button type="button" className="bt bt-pequeno" onClick={ir}>Tentar de novo</button>
    </div>
  );
}

const Fechar = ({ aoFechar }) => <button type="button" className="bt bt-pequeno" onClick={aoFechar}>Fechar</button>;

export function JanelaQuadros({ id, aoFechar }) {
  const s = useNaPlaca(() => linhaApi(id, "quadros", {}));
  return (
    <Janela titulo="Ver quadros" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <Estado {...s} msg="O motor tira 8 quadros do vídeo editado na placa…" />
      {s.r && (s.r.pendencia ? <p className="texto-p lt-pendencia">{s.r.pendencia}</p>
        : <img className="lt-folha" src={`${arq(id, s.r.folha)}?t=${s.r.carimbo}`} alt="Folha com 8 quadros do vídeo editado" />)}
    </Janela>
  );
}

export function JanelaPrevia({ id, quadro, qps, aoFechar }) {
  const s = useNaPlaca(() => linhaApi(id, "previa", { quadro }));
  return (
    <Janela titulo="Prévia de 10 s" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <Estado {...s} msg="O motor está gravando o trecho em volta da agulha na placa…" />
      {s.r && (s.r.pendencia ? <p className="texto-p lt-pendencia">{s.r.pendencia}</p> : (
        <>
          <video className="lt-folha" controls src={`${arq(id, s.r.video)}?t=${s.r.carimbo}`} />
          <p className="texto-p">De {tc(Math.round(s.r.de_s * qps), qps)} a {tc(Math.round(s.r.ate_s * qps), qps)}, com os seus cortes
            {s.r.com_audio ? "" : " (sem áudio neste trecho)"}. Música e efeitos entram na gravação inteira.</p>
        </>
      ))}
    </Janela>
  );
}

export function JanelaAtalhos({ aoFechar }) {
  return (
    <Janela titulo="Atalhos da linha do tempo" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <table className="tabela lt-atalhos" data-fn="li_atalhos">
        <tbody>
          {ATALHOS_TXT.map(([t, n]) => <tr key={t}><td>{n}</td><td><span className="tecla">{t}</span></td></tr>)}
          {ATALHOS_BREVE.map(([t, n]) => <tr key={t} className="em-breve"><td>{n} <span className="selo selo-breve">em breve</span></td><td><span className="tecla">{t}</span></td></tr>)}
        </tbody>
      </table>
      <p className="texto-p">Não disparam enquanto você escreve num campo de texto.</p>
      <p className="rotulo">Ímã</p>
      <p className="texto-p">Gruda na agulha, nas bordas e nos marcadores. Ao aparar, a peça para na borda da vizinha.</p>
    </Janela>
  );
}

export function JanelaNovaTrilha({ fazer, aoFechar }) {
  const [indo, setIndo] = useState(false);
  const criar = async tipo => {
    setIndo(true);
    const r = await fazer("trilha", { acao: "criar", tipo });
    setIndo(false);
    if (r) aoFechar();
  };
  return (
    <Janela titulo="Nova trilha" aoFechar={aoFechar} pe={<button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoFechar}>Cancelar</button>}>
      <p className="texto-p lt-janela-texto">Escolha o tipo da trilha nova. Ela entra embaixo das outras.</p>
      <div className="lt-tipos">
        <button type="button" className="bt bt-pequeno" data-fn="li_trilhas" disabled={indo} onClick={() => criar("video")}><Film className="ico ico-p" />Vídeo</button>
        <button type="button" className="bt bt-pequeno" data-fn="li_trilhas" disabled={indo} onClick={() => criar("audio")}><Music className="ico ico-p" />Áudio</button>
        <button type="button" className="bt bt-pequeno" data-fn="li_legenda_trilha" disabled aria-disabled="true"
          title="Legenda própria por trilha chega depois; hoje a legenda segue a voz sozinha"><Captions className="ico ico-p" />Legenda<span className="selo selo-breve">em breve</span></button>
      </div>
    </Janela>
  );
}

export function JanelaRefazerBloco({ id, b, avisar, aoFeito, aoFechar }) {
  const [desde, setDesde] = useState(DESDE[0][0]);
  const [indo, setIndo] = useState(false);
  const ir = async () => {
    setIndo(true);
    try {
      const r = await reprovarBloco(id, b, desde);
      avisar(`Bloco ${b} vai ser refeito${r.retomou ? "; a produção seguiu" : ""}.`);
      aoFeito();
      aoFechar();
    } catch (er) { avisar(er.message || String(er), "erro"); setIndo(false); }
  };
  const pe = (
    <>
      <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoFechar} disabled={indo}>Cancelar</button>
      <button type="button" className="bt bt-principal bt-pequeno" data-fn="li_recriar_bloco" onClick={ir} disabled={indo}>
        <RefreshCw className="ico ico-p" />{indo ? "Pedindo…" : "Refazer"}
      </button>
    </>
  );
  return (
    <Janela titulo={`Refazer o bloco ${b}`} aoFechar={aoFechar} pe={pe}>
      <p className="texto-p lt-janela-texto">O MOTOR MORPH refaz só este bloco, a partir da etapa escolhida, e a linha do tempo recebe o que mudar (sua edição fica; confira os clipes depois). Usa a placa de vídeo e a IA.</p>
      <label className="prop"><span className="rotulo">A partir da etapa</span>
        <select className="campo" value={desde} onChange={ev => setDesde(ev.target.value)} disabled={indo}>
          {DESDE.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </label>
    </Janela>
  );
}

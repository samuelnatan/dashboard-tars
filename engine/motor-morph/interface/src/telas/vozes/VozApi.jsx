// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "../../api.js";
import { hrefDe } from "../../rota.js";
import AvisoGemini from "../conexoes/AvisoGemini.jsx";
import AvisoGoogle from "../conexoes/AvisoGoogle.jsx";
import Player from "./Player.jsx";
import { grava, ler } from "./comum.js";

const U = encodeURIComponent;
const PROVEDORES = [["gemini_tts", "Gemini · grátis", "/api/voz/gemini/vozes"], ["google_tts", "Google Cloud · avançado", "/api/voz/google/vozes"]];

// "Voz por API" da tela Vozes: o texto colado vai ao Google pela internet e volta narrado, sem a placa de vídeo
export default function VozApi({ texto, idioma, avisar }) {
  const [prov, setProv] = useState(() => ler("motor_morph_voz_api", "gemini_tts"));
  const [lista, setLista] = useState(null);
  const [vozes, setVozes] = useState(() => ler("motor_morph_voz_api_voz", {}));
  const [job, setJob] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vivo = true;
    setLista(null);
    api(PROVEDORES.find(p => p[0] === prov)[2]).then(r => { if (vivo) setLista(r.vozes || []); })
      .catch(e => { if (vivo) setLista({ erro: e.message || String(e) }); });
    return () => { vivo = false; };
  }, [prov]);
  const gerando = !!job && job.situacao === "gerando";
  useEffect(() => {
    if (!gerando) return undefined;
    const t = setTimeout(() => api(`/api/voz/api/${U(job.id)}`).then(s => setJob({ ...s, id: job.id }))
      .catch(e => setJob({ id: job.id, situacao: "falhou", erro: e.message || String(e) })), 2000);
    return () => clearTimeout(t);
  }, [job, gerando]);

  const opcoes = Array.isArray(lista) ? lista : [];
  const escolhida = opcoes.find(v => v.id === (vozes[prov] || {}).id) || opcoes[0];
  const trocar = p => { setProv(p); grava("motor_morph_voz_api", p); };
  const escolher = id => { const n = { ...vozes, [prov]: opcoes.find(v => v.id === id) }; setVozes(n); grava("motor_morph_voz_api_voz", n); };
  const gerar = async () => {
    if (!texto.trim()) { avisar("Cole o texto que a voz vai falar.", "erro"); return; }
    setOcupado(true);
    try {
      const r = await api("/api/voz/api/narrar", { provedor: prov, voz: escolhida, texto, idioma });
      setJob({ id: r.id, situacao: "gerando" });
    } catch (e) { avisar(e.message || String(e), "erro"); } finally { setOcupado(false); }
  };
  const audio = job ? `/api/voz/api/${U(job.id)}/audio` : "";
  return (
    <section className="cartao voz-api" aria-labelledby="voz-api-titulo">
      <div className="cartao-cab">
        <div>
          <span className="rotulo">Voz por API</span>
          <h2 className="titulo-secao" id="voz-api-titulo">Quem narra pela internet</h2>
        </div>
      </div>
      <div className="segmentos" role="group" aria-label="Serviço de voz">
        {PROVEDORES.map(([k, n]) => (
          <button key={k} type="button" className={k === prov ? "ativo" : ""} aria-pressed={k === prov} disabled={gerando} onClick={() => trocar(k)}>{n}</button>
        ))}
      </div>
      {prov === "gemini_tts" ? <AvisoGemini /> : <AvisoGoogle />}
      {lista === null ? <p className="texto-p" role="status">carregando as vozes…</p>
        : lista.erro ? <p className="texto-p dica-erro" role="alert">{lista.erro} <a className="link-p" href={hrefDe("/conexoes")}>Abrir Conexões</a></p>
        : (
          <span className="fila">
            <label className="texto-p" htmlFor="voz-api-voz">Voz</label>
            <select className="campo campo-p" id="voz-api-voz" value={escolhida ? escolhida.id : ""} onChange={e => escolher(e.target.value)} disabled={gerando}>
              {opcoes.map(v => <option key={v.id} value={v.id}>{v.nome}{v.familia && v.familia !== "Gemini" ? ` · ${v.familia}` : ""}</option>)}
            </select>
          </span>
        )}
      <button type="button" className="bt bt-principal" onClick={gerar} disabled={!escolhida || ocupado || gerando}>
        {gerando ? "Narrando pela internet…" : "Gerar a narração"}
      </button>
      <p className="texto-p">O texto vai pela internet ao Google e volta narrado; não usa a placa de vídeo. Para narrar um vídeo, escolha a mesma voz na etapa Voz do projeto.</p>
      {job && job.situacao === "falhou" && <p className="texto-p dica-erro" role="alert">Não narrou: {job.erro}</p>}
      {job && job.situacao === "pronto" && (
        <>
          <p className="texto-p">{job.voz} · {job.duracao_s} s de áudio, feito em {job.segundos} s</p>
          <Player url={audio} />
          <a className="bt bt-pequeno" href={audio} download="narracao.wav"><Download className="ico ico-p" />Baixar o áudio (WAV)</a>
        </>
      )}
    </section>
  );
}

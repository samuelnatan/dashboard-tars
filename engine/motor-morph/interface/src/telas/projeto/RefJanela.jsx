// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { Ear, Upload } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { fmt, seg } from "./comum.js";
import { andamentoOuvir, ouvirLink } from "./dadosPlano.js";

// colar o roteiro, enviar um arquivo de texto ou ouvir o link de um vídeo (a fala vira o texto da referência)
export default function RefJanela({ i, inicial, foco, ocupado, aoSalvar, aoFechar }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState(inicial || "");
  const [link, setLink] = useState("");
  const [ouvindo, setOuvindo] = useState(false);
  const [passo, setPasso] = useState(null);
  const [veio, setVeio] = useState("");  // de onde veio o texto do link: "legenda do YouTube" ou "transcrição na placa"
  const [descartar, setDescartar] = useState(false);
  // enquanto ouve: o passo do servidor (baixando, esperando a placa, ouvindo) a cada 2 s, em vez de um botão parado
  useEffect(() => {
    if (!ouvindo) { setPasso(null); return undefined; }
    const t = setInterval(() => { andamentoOuvir().then(setPasso).catch(() => {}); }, 2000);
    return () => clearInterval(t);
  }, [ouvindo]);
  const refTexto = useRef(null), refLink = useRef(null);
  // depois do foco da Janela, para ela ainda devolver o foco a quem abriu
  useEffect(() => {
    const t = setTimeout(() => { const el = (foco === "link" ? refLink : refTexto).current; if (el) el.focus(); }, 40);
    return () => clearTimeout(t);
  }, [foco]);

  const arquivo = ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (f) f.text().then(t => setTexto(t.slice(0, 120000))).catch(er => avisar("Não consegui ler o arquivo: " + er.message, "erro"));
  };
  const ouvir = async () => {
    const url = link.trim();
    if (!url) { avisar("Cole o link do vídeo primeiro.", "erro"); if (refLink.current) refLink.current.focus(); return; }
    setOuvindo(true); setVeio("");
    try {
      const r = await ouvirLink(url);
      setTexto(String(r.texto || "").slice(0, 120000));
      setVeio(r.origem || "");
      avisar(`Texto do vídeo pronto, veio da ${r.origem}: ${fmt(r.palavras)} palavras, ${String(r.minutos).replace(".", ",")} min (confira e salve).`);
    } catch (er) { avisar(er.message || String(er), "erro"); }
    finally { setOuvindo(false); }
  };
  const salvar = async () => { if (await aoSalvar(texto.trim())) aoFechar(); };
  // como na tela atual: texto mexido não some sem perguntar (Esc, clique fora ou Cancelar)
  // (em dois toques: o primeiro avisa na própria janela, o segundo fecha)
  const fechar = () => { if (texto !== (inicial || "") && !descartar) { setDescartar(true); return; } aoFechar(); };

  return (
    <Janela titulo={`Referência ${i + 1}`} aoFechar={fechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={fechar}>Cancelar</button>
        <button type="button" className="bt bt-principal" onClick={salvar} disabled={!!ocupado || ouvindo}>{ocupado ? "Salvando…" : "Salvar"}</button>
      </>
    }>
      <div className="pp-janela">
        {descartar && <p className="texto-p" role="alert">O que você escreveu nesta janela ainda não foi salvo. Salve, ou feche de novo para descartar.</p>}
        <p className="texto-p">Cole o roteiro ou envie um arquivo de texto (.txt, .md, .srt).</p>
        <label className="pp-campo-bloco">
          <span className="rotulo">Texto do roteiro</span>
          <textarea ref={refTexto} className="campo pp-area" rows={12} maxLength={120000} placeholder="Cole aqui o texto do roteiro…"
            value={texto} onChange={ev => setTexto(ev.target.value)} />
          <span className="pp-dica">{fmt(texto.length)} de 120.000 caracteres</span>
        </label>
        <label className="bt bt-pequeno pp-arquivo">
          <Upload className="ico ico-p" />Enviar arquivo
          <input type="file" accept=".txt,.md,.srt,text/plain" className="pp-oculto" onChange={arquivo} />
        </label>
        <div className="pp-campo-bloco">
          <label className="rotulo" htmlFor="pp-ref-link">Link de um vídeo</label>
          <div className="pp-campo-com-bt">
            <input id="pp-ref-link" ref={refLink} className="campo" type="url" placeholder="ou o link de um vídeo…" value={link}
              onChange={ev => setLink(ev.target.value)} onKeyDown={ev => { if (ev.key === "Enter" && !ouvindo) ouvir(); }} />
            <button type="button" className="bt bt-pequeno" onClick={ouvir} disabled={ouvindo} data-fn="nv_ouvir_link"
              title="Usa a legenda do vídeo do YouTube quando ele tem (sem a placa de vídeo); sem legenda, a Motor MORPH ouve os primeiros 30 min na placa de vídeo e escreve o que é falado">
              <Ear className="ico ico-p" />{ouvindo ? "Ouvindo o link…" : "Ouvir o link"}
            </button>
          </div>
          {/* o contador fica fora da região "status": o leitor de tela anuncia a troca de passo, não cada segundo */}
          <span className="pp-dica" data-fn="nv_ouvir_link_andamento">
            <span role="status">{ouvindo && passo && passo.passo ? passo.passo
              : veio ? <span data-fn="nv_ouvir_link_legenda">O texto veio da {veio}.</span>
              : "Ouvir o link: se o vídeo do YouTube tem legenda, a Motor MORPH usa a legenda, sem a placa de vídeo; sem legenda, ouve os primeiros 30 min na placa e transforma a fala em texto."}</span>
            {ouvindo && passo && passo.passo && <span aria-hidden="true"> · {seg(passo.segundos)}</span>}
          </span>
        </div>
      </div>
    </Janela>
  );
}

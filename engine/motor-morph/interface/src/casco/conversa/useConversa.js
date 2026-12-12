// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { lerConversa, mandarMensagem } from "./dados.js";

// estado de uma conversa (ler, mandar, anexo): a gaveta da Pandorinha e a aba Conversa do vídeo usam o mesmo
export function useConversa(url, { ativa, avisar, aoResposta }) {
  const [msgs, setMsgs] = useState([]);
  const [base, setBase] = useState(0);
  const [lida, setLida] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erroCarga, setErroCarga] = useState("");
  const [pensando, setPensando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");
  const [texto, setTexto] = useState("");
  const [anexo, setAnexo] = useState(null);
  const urlAtual = useRef(url);
  useEffect(() => { urlAtual.current = url; }, [url]);

  const carregar = useCallback(async () => {
    if (!url) return;
    setCarregando(true);
    setErroCarga("");
    try {
      const m = await lerConversa(url);
      if (urlAtual.current === url) { setMsgs(m); setBase(m.length); }
    } catch (e) {
      if (urlAtual.current === url) setErroCarga(e.message || String(e));
    } finally {
      if (urlAtual.current === url) setCarregando(false);
    }
  }, [url]);

  // só lê com a conversa à vista, uma vez por vídeo (ler não gasta nada)
  useEffect(() => {
    if (!ativa || !url || lida === url) return;
    setLida(url); setMsgs([]); setBase(0); setErroEnvio(""); setAnexo(null);
    carregar();
  }, [ativa, url, lida, carregar]);

  const enviar = async () => {
    const t = texto.trim(), ax = anexo, deUrl = url;
    if ((!t && !ax) || !deUrl || pensando) return;
    setPensando(true);
    setErroEnvio("");
    setMsgs(m => [...m, { quem: "voce", texto: t + (ax ? `\n📎 ${ax.nome}` : ""), provisoria: true }]);
    setTexto("");
    setAnexo(null);
    try {
      const r = await mandarMensagem(deUrl, t, ax);
      if (urlAtual.current === deUrl) {
        setMsgs(m => [...m.filter(x => !x.provisoria), ...(r.mensagens || [])]);
        if (aoResposta) aoResposta();
      }
    } catch (e) {
      const msg = "A Motor MORPH não respondeu: " + (e.message || String(e));
      if (urlAtual.current === deUrl) {
        setMsgs(m => m.filter(x => !x.provisoria));
        setErroEnvio(msg);
        setTexto(t);
        setAnexo(ax);
      }
      avisar(msg, "erro");
    } finally {
      setPensando(false);
    }
  };
  const tirarAcoes = i => setMsgs(m => m.map((x, j) => (j === i ? { ...x, acoes: [] } : x)));
  // outra tela (a aba ou a gaveta) conversou neste vídeo: a próxima vez que esta aparecer, relê
  const esquecer = () => setLida("");

  return { msgs, base, carregando, erroCarga, pensando, erroEnvio, texto, setTexto, anexo, setAnexo, carregar, enviar, tirarAcoes, esquecer };
}

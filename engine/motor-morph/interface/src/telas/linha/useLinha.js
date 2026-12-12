// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { editavel, linhaApi } from "./dados.js";

// o documento da linha do tempo mora no servidor: esta tela lê, manda UMA operação por gesto e relê
export function useLinha(id, avisar) {
  const [e, setE] = useState(null);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState("");
  const [onda, setOnda] = useState(null);
  const [ondaIndo, setOndaIndo] = useState(false);
  const eRef = useRef(null);
  const vivo = useRef(true);

  const carregar = useCallback(async () => {
    try {
      const d = await linhaApi(id, "");
      if (vivo.current) { eRef.current = d; setE(d); setErro(""); }
      return d;
    } catch (er) {
      if (vivo.current) setErro(er.message || String(er));
      return null;
    }
  }, [id]);

  useEffect(() => {
    vivo.current = true;
    eRef.current = null; setE(null); setOnda(null);
    carregar();
    return () => { vivo.current = false; };
  }, [carregar]);

  const op = useCallback(async (nome, args) => {
    const d = eRef.current;
    if (!editavel(d)) {
      avisar(d && d.documento && d.documento.somente_leitura ? "Linha do tempo aberta só para ver." : "A linha do tempo edita depois da primeira montagem.", "erro");
      return null;
    }
    try {
      const r = await linhaApi(id, "op", { op: nome, args });
      setSalvo(new Date().toLocaleTimeString("pt-BR"));
      if (r.resultado && r.resultado.aviso) avisar(r.resultado.aviso);
      return r;
    } catch (er) {
      avisar(er.message || String(er), "erro");
      return null;
    } finally { await carregar(); }
  }, [id, avisar, carregar]);

  // desfazer, refazer, proposta e versões: erro vira aviso e a linha relê no fim
  const pedir = useCallback(async (acao, corpo) => {
    try { return await linhaApi(id, acao, corpo); }
    catch (er) { avisar(er.message || String(er), "erro"); return null; }
    finally { await carregar(); }
  }, [id, avisar, carregar]);

  const voz = e ? ((e.documento.acervo || {}).m_voz || {}).impressao || "" : "";
  // a onda é calculada na placa: só sai quando a pessoa pede, uma vez por narração
  const pedirOnda = useCallback(async () => {
    setOndaIndo(true);
    try {
      const o = await linhaApi(id, "onda");
      if (vivo.current && o && o.picos) setOnda({ ...o, de: voz });
      else if (vivo.current) avisar("A forma de onda não veio desta vez. Tente de novo.", "erro");
    } catch (er) { avisar(er.message || String(er), "erro"); }
    finally { if (vivo.current) setOndaIndo(false); }
  }, [id, voz, avisar]);

  return { e, eRef, erro, carregar, op, pedir, salvo, onda: onda && onda.de === voz ? onda : null, pedirOnda, ondaIndo };
}

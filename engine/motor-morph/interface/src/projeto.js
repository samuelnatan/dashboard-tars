// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api.js";

export const U = encodeURIComponent;

// O projeto inteiro como o servidor devolve em GET /api/projetos/<id> (entrada, etapas, roteiro, voz, estado, avisos...),
// o mesmo objeto que as telas atuais recebem de P.projeto(id). Relê sozinho a cada 4 s enquanto a produção roda e quando
// a aba volta a aparecer. recarregar() relê na hora (use depois de gravar).
export function useProjeto(id) {
  const [p, setP] = useState(null);
  const [erro, setErro] = useState("");
  const vivo = useRef(true);
  const recarregar = useCallback(async () => {
    if (!id) return null;
    try {
      const d = await api("/api/projetos/" + U(id));
      if (vivo.current) { setP(d); setErro(""); }
      return d;
    } catch (e) {
      if (vivo.current) setErro(e.message || String(e));
      return null;
    }
  }, [id]);

  useEffect(() => {
    vivo.current = true;
    setP(null);
    recarregar();
    return () => { vivo.current = false; };
  }, [recarregar]);

  const rodando = !!p && p.estado === "rodando";
  useEffect(() => {
    const aoVoltar = () => { if (!document.hidden) recarregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    // a Conversa e o Procurar (casco) avisam quando mexeram num vídeo: a tela aberta relê na hora, como o rotear() da tela anterior
    window.addEventListener("motor_morph:mudou", recarregar);
    const t = rodando ? setInterval(() => { if (!document.hidden) recarregar(); }, 4000) : null;
    return () => { document.removeEventListener("visibilitychange", aoVoltar); window.removeEventListener("motor_morph:mudou", recarregar); if (t) clearInterval(t); };
  }, [rodando, recarregar]);

  return { p, erro, recarregar };
}

// grava campos do projeto (a mesma rota de P.config na tela atual); o servidor valida tudo
export const configurar = (id, campos) => api(`/api/projetos/${U(id)}/config`, campos);

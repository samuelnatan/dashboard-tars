// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { noPrograma, qpsDe, seqDe, sincronizar, totalDe } from "./dados.js";

// agulha e prévia leve: a agulha anda a cada quadro direto no desenho; o texto do tempo atualiza ~12 vezes por segundo
export function useTocador(id, eRef) {
  const agRef = useRef(0), velRef = useRef(0), corrida = useRef(0), ultimo = useRef(0), conta = useRef(0), tick = useRef(0), rolMao = useRef(0);
  const agEl = useRef(null), roloRef = useRef(null), videoRef = useRef(null), audioRef = useRef(null), ppqRef = useRef(0);
  const [agulha, setAgulha] = useState(0);
  const [vel, setVel] = useState(0);
  const [semImagem, setSemImagem] = useState(true);

  const prever = useCallback((f = agRef.current) => {
    const e = eRef.current, v = videoRef.current, a = audioRef.current;
    if (!e || !v || !a) return;
    const seq = seqDe(e), tocar = velRef.current > 0;
    const tem = sincronizar(v, noPrograma(seq, f, "video"), f, tocar, velRef.current, e, id);
    sincronizar(a, noPrograma(seq, f, "audio"), f, tocar, velRef.current, e, id);
    setSemImagem(!tem);
  }, [eRef, id]);

  const pintar = useCallback(rolar => {
    const x = agRef.current * ppqRef.current;
    if (agEl.current) agEl.current.style.transform = `translateX(${x}px)`;
    const agora = performance.now();
    if (agora - tick.current > 80 || !velRef.current) { tick.current = agora; setAgulha(agRef.current); }
    const r = roloRef.current;
    // tocando, a régua acompanha; se a pessoa rolou com a mão há pouco, não puxa
    if (rolar && r && velRef.current && Date.now() - rolMao.current > 1500 && (x > r.scrollLeft + r.clientWidth - 40 || x < r.scrollLeft)) r.scrollLeft = x - 60;
  }, []);

  const parar = useCallback(() => {
    corrida.current++; velRef.current = 0; setVel(0); setAgulha(agRef.current); prever();
  }, [prever]);

  const tocar = useCallback(v => {
    const n = ++corrida.current;
    velRef.current = v; setVel(v); ultimo.current = 0; prever();
    const laco = t => {
      if (n !== corrida.current) return;
      const e = eRef.current, total = totalDe(e);
      const dt = ultimo.current ? (t - ultimo.current) / 1000 : 0;
      ultimo.current = t;
      agRef.current = Math.max(0, Math.min(total, agRef.current + dt * qpsDe(e) * v));
      pintar(true);
      if (agRef.current >= total || (v < 0 && agRef.current <= 0)) { parar(); return; }
      // para frente o navegador anda sozinho; confere a cada 6 quadros
      if (v < 0 || !(++conta.current % 6)) prever();
      requestAnimationFrame(laco);
    };
    requestAnimationFrame(laco);
  }, [eRef, pintar, prever, parar]);

  const irPara = useCallback(f => {
    agRef.current = Math.max(0, Math.min(totalDe(eRef.current), Math.round(f)));
    pintar(false); setAgulha(agRef.current);
    if (!velRef.current) prever();
  }, [eRef, pintar, prever]);

  useEffect(() => () => { corrida.current++; }, []);

  return { agRef, velRef, rolMao, agEl, roloRef, videoRef, audioRef, ppqRef, agulha, vel, semImagem, prever, pintar, parar, tocar, irPara };
}

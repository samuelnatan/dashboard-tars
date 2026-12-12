// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { api } from "../../api.js";
import { configurar, U } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";

const rotulo = o => o.nome + (o.total_s != null ? ` · ~${Math.max(1, Math.round(o.total_s / 60))} min` : "");

// capricho de quem escreve, com o tempo estimado (como P.capricho da tela atual): só lê ao abrir, grava ao escolher
export default function RoteiroCapricho({ id, desligado }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState("");
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const ler = useCallback(async () => {
    setErro("");
    try { const r = await api(`/api/projetos/${U(id)}/caprichos`); if (vivo.current) setD(r); }
    catch (x) { if (vivo.current) setErro(x.message); }
  }, [id]);
  useEffect(() => { ler(); }, [ler]);

  async function escolher(o) {
    if (!d || o.id === d.atual) return;
    setGravando(o.id);
    try { await configurar(id, { capricho: o.id }); avisar(`Capricho: ${o.nome}.`); await ler(); }
    catch (x) { avisar(x.message, "erro"); }
    finally { if (vivo.current) setGravando(""); }
  }

  const opcoes = (d && d.opcoes) || [];
  const atual = d ? opcoes.find(o => o.id === d.atual) : null;
  return (
    <div className="ajuste" data-fn="capricho">
      <div className="ajuste-cab"><span id="rt-cap-rotulo">Capricho</span><span className="texto-3">tempo estimado</span></div>
      {erro ? (
        <div className="rt-cap-erro" role="alert">
          <p className="rt-erro">Não consegui ler o capricho: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button>
        </div>
      ) : !d ? (
        <p className="texto-p" role="status">Lendo o capricho…</p>
      ) : (
        <div className="segmentos rt-seg rt-cap" role="radiogroup" aria-labelledby="rt-cap-rotulo" aria-busy={!!gravando}>
          {opcoes.map(o => {
            const on = o.id === d.atual;
            return (
              <button key={o.id} type="button" role="radio" aria-checked={on} className={on ? "ativo" : ""}
                disabled={!o.disponivel || desligado || !!gravando} title={o.disponivel ? o.nota || undefined : o.motivo}
                onClick={() => escolher(o)}>
                {on && <motion.span layoutId="rt-cap-pilula" className="rt-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                <span className="rt-seg-txt">{gravando === o.id ? "Gravando…" : rotulo(o)}</span>
              </button>
            );
          })}
        </div>
      )}
      {atual && atual.nota && <p className="texto-p">{atual.nota}</p>}
    </div>
  );
}

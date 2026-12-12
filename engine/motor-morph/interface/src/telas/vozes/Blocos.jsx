// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Pause, Play, RotateCw } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { useMovimento, virgula } from "./comum.js";
import { audioBloco, lerBlocos, refazer } from "./dados.js";

// ouvir um por um, marcar os ruins e gerar de novo só eles; "Só remontar" junta os blocos sem gerar nada
export default function Blocos({ job, tocador, aoRefazer }) {
  const avisar = useAvisar();
  const m = useMovimento();
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [marcados, setMarcados] = useState([]);
  const [ocupado, setOcupado] = useState("");
  const carregar = useCallback(async () => {
    setErro("");
    try { setLista((await lerBlocos(job)).blocos || []); } catch (e) { setErro(e.message); }
  }, [job]);
  useEffect(() => { carregar(); }, [carregar]);
  const marcar = idx => setMarcados(l => (l.includes(idx) ? l.filter(x => x !== idx) : [...l, idx]));
  const mandar = async so => {
    const bl = so ? [] : marcados;
    setOcupado(so ? "so" : "marcados");
    try {
      const r = await refazer(job, bl);
      aoRefazer(r.id, bl.length ? `refazendo ${bl.length} bloco(s)` : "remontando");
    } catch (e) { avisar(e.message, "erro"); }
    finally { setOcupado(""); }
  };
  if (erro) {
    return (
      <div className="erro-carga" role="alert">
        <span className="texto-p">Não deu para ler os blocos: {erro}</span>
        <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  }
  if (!lista) return <p className="texto-p" role="status">Lendo os blocos…</p>;
  const n = marcados.length;
  return (
    <div className="blocos-corpo" data-fn="vz_blocos">
      <p className="texto-p">Marque os blocos que saíram ruins: só eles são gerados de novo (com outra semente) e o áudio é remontado. Os outros ficam iguais.</p>
      {lista.length ? (
        <ul className="linhas">
          {lista.map((b, i) => {
            const k = `bloco-${job}-${b.idx}`;
            const toca = tocador.chave === k;
            return (
              <motion.li key={b.idx} className="linha bloco" {...m.entra(i)}>
                <span className="bloco-num">{b.idx}</span>
                <div className="linha-texto">
                  <div className="linha-titulo" title={String(b.texto || "")}>{String(b.texto || "")}</div>
                  <div className="linha-meta">
                    {virgula(b.duracao || 0)} s
                    {b.ouvir && <span className="selo selo-atraso">ouvir</span>}
                    {b.refeito && <span className="selo selo-ok">refeito</span>}
                  </div>
                </div>
                <div className="linha-fim">
                  <button type="button" className="bt bt-icone bt-pequeno" onClick={() => tocador.tocar(k, audioBloco(job, b.idx))}
                    aria-label={`${toca ? "Parar" : "Ouvir"} o bloco ${b.idx}`} title={toca ? "Parar o bloco" : "Ouvir o bloco"}>
                    {toca ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}
                  </button>
                  <label className="marcar">
                    <input type="checkbox" checked={marcados.includes(b.idx)} onChange={() => marcar(b.idx)} aria-label={`Refazer o bloco ${b.idx}`} />Ruim
                  </label>
                </div>
              </motion.li>
            );
          })}
        </ul>
      ) : <p className="texto-p">Esta narração não tem blocos guardados.</p>}
      <div className="fila blocos-pe">
        <button type="button" className="bt bt-pequeno" onClick={() => mandar(false)} disabled={!n || !!ocupado} title="Gera de novo só os marcados, na placa de vídeo">
          <RotateCw className="ico ico-p" />{ocupado === "marcados" ? "Refazendo…" : "Refazer os marcados"}
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => mandar(true)} disabled={!!ocupado} title="Junta os blocos de novo, sem gerar nada">
          <RotateCw className="ico ico-p" />{ocupado === "so" ? "Remontando…" : "Só remontar"}
        </button>
        <span className="texto-p" role="status">{n ? `${n} ${n === 1 ? "bloco marcado" : "blocos marcados"}` : "Nenhum bloco marcado"}</span>
      </div>
    </div>
  );
}

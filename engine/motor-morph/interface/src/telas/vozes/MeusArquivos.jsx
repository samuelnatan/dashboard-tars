// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { FileAudio } from "lucide-react";
import BotaoOuvir from "./BotaoOuvir.jsx";
import { virgula } from "./comum.js";
import { lerArquivos, urlArquivo } from "./dadosBiblioteca.js";

export default function MeusArquivos({ som, aoUsar, m }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    try { setLista(await lerArquivos()); setErro(""); } catch (e) { setErro(e.message || String(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return (
    <section className="cartao" aria-label="Meus arquivos" data-fn="vz_meus_arquivos">
      <div className="vb-lista-cab">
        <div>
          <h2 className="titulo-secao">Meus arquivos</h2>
          <p className="texto-p">Áudios seus guardados no MOTOR MORPH. Para clonar, use de 10 a 30 s de fala limpa, sem música.</p>
        </div>
      </div>
      {erro && (
        <div className="vb-alerta" role="alert">
          <span>Não deu para ler os seus áudios: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {!lista && !erro && <p className="texto-p" role="status">Lendo os seus áudios…</p>}
      {lista && lista.length === 0 && (
        <div className="vazio">
          <h3>Nenhum áudio enviado ainda.</h3>
          <p>Envie um áudio em Clonar voz: ele fica guardado aqui para usar de novo.</p>
        </div>
      )}
      {lista && lista.length > 0 && (
        <div className="linhas">
          {lista.map((a, i) => (
            <motion.div className="linha" key={a.id} {...m.entra(i)}>
              <span className="vb-arq-ico" aria-hidden="true"><FileAudio className="ico" /></span>
              <div className="linha-texto">
                <p className="linha-titulo">Áudio enviado</p>
                <p className="linha-meta">{a.quando} · {virgula(a.duracao_s)} s</p>
              </div>
              {Number(a.duracao_s) < 10 && <span className="selo selo-atraso">curto demais · mínimo 10 s</span>}
              <div className="linha-fim">
                <BotaoOuvir className="vb-ouvir-linha" tocando={som.chave === "arq:" + a.id} aoClicar={() => som.tocar("arq:" + a.id, urlArquivo(a.id))} rotulo={`Ouvir o áudio de ${a.quando}`} />
                <button type="button" className="bt bt-pequeno" onClick={() => aoUsar(a)}>Usar para clonar</button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}

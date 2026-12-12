// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion } from "motion/react";
import { Bot, Clock } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { cascata, horaDe, mudarEscreve } from "./dadosCerebros.js";

const PODE = [
  ["Ver projetos e estado", "sim", "cb-ok"],
  ["Criar projeto e escrever roteiro", "sim", "cb-ok"],
  ["Mandar produzir (usa a placa de vídeo)", "sim · entra na fila da placa sem pedir o seu OK", "cb-at"],
  ["Publicar ou apagar vídeo", "nunca (não existe ferramenta)", "cb-at"],
];

export default function CerebrosUso({ g, menos, aoMudou }) {
  const avisar = useAvisar();
  const [mudando, setMudando] = useState(false);
  const desde = horaDe(g.ultimo);
  const tarefas = g.tarefas;

  async function trocar() {
    setMudando(true);
    try {
      await mudarEscreve(!g.escreve);
      await aoMudou();
      avisar("Salvo.");
    } catch (e) {
      avisar(e.message, "erro");
    } finally {
      setMudando(false);
    }
  }

  return (
    <div className="cb-duas">
      <div className="cartao compacto">
        <h3 className="cb-subtitulo">O que elas podem fazer</h3>
        <ul>
          {PODE.map(([t, r, c], i) => (
            <motion.li key={t} className="cb-pode" {...cascata(menos, i)}>
              <span>{t}</span><b className={c}>{r}</b>
            </motion.li>
          ))}
          <li className="cb-pode">
            <span id="cb-escreve-rotulo">A IA conectada escreve roteiro, revisão e direção</span>
            <button type="button" className="cb-liga" role="switch" aria-checked={!!g.escreve} aria-label="A IA conectada escreve os textos"
              aria-describedby="cb-escreve-nota" onClick={trocar} disabled={mudando} />
          </li>
        </ul>
        <p className="texto-p" id="cb-escreve-nota" data-fn="ia_guia_sem_conexao_avisa">
          Ligado: os pedidos de texto viram tarefas para a IA conectada (bom quando a cota do Claude acabar); se nenhuma IA estiver conectada, o MOTOR MORPH não fica esperando: passa para a próxima IA da lista ou, se não houver outra, para com aviso. Desligado: vale o que está em <a href={hrefDe("/inteligencia")}>Personalizar inteligência</a>.
        </p>
      </div>

      <div className="cartao compacto">
        <h3 className="cb-subtitulo">O que elas fizeram</h3>
        {g.ultimo ? (
          <p className="texto-p cb-dica"><Clock className="ico ico-p" aria-hidden="true" /><span>{desde} último contato · {g.cliente || "IA guia"}</span></p>
        ) : (
          <p className="texto-p">Nenhum contato de IA registrado ainda.</p>
        )}
        {tarefas.length ? (
          <div className="linhas cb-linhas">
            {tarefas.map((t, i) => (
              <motion.div key={`${t.criada}-${t.etapa}-${i}`} className="linha" {...cascata(menos, i)}>
                <span className="cb-tile"><Bot className="ico" aria-hidden="true" /></span>
                <div className="linha-texto">
                  <div className="linha-titulo">{t.etapa}{t.projeto ? " · " + t.projeto : ""}</div>
                  <div className="linha-meta">{(t.criada || "").slice(11, 16)} · {t.estado === "pegada" ? "pegou a tarefa" : "esperando a IA"}</div>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <p className="cb-vazio">Nenhuma tarefa esperando a IA guia. Com "A IA conectada escreve" ligado, os pedidos de texto aparecem aqui até uma IA pegar.</p>
        )}
        <p className="texto-p">O histórico completo do que cada IA fez ainda não é guardado; aqui aparecem o último contato e as tarefas abertas.</p>
      </div>
    </div>
  );
}

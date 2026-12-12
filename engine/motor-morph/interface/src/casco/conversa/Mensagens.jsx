// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { hrefDe } from "../../rota.js";
import AcoesDaMensagem from "./AcoesDaMensagem.jsx";
import { AVATAR } from "./dados.js";

const semAvatar = ev => { ev.currentTarget.style.visibility = "hidden"; };

function FalaDaMotorMorph({ children, erro, ...resto }) {
  return (
    <motion.div className="msg msg-motor_morph" {...resto}>
      <img className="msg-avatar" src={AVATAR} alt="" onError={semAvatar} />
      <div className="msg-corpo">{children}</div>
    </motion.div>
  );
}

export default function Mensagens(props) {
  const { semAlvo, filaCarregando, temProjetos, erroFila, aoTentarFila, msgs, base, carregando, erroCarga, aoTentar,
    pensando, erroEnvio, projeto, ir, aoTirarAcoes, aoProduziu } = props;
  const calmo = useReducedMotionConfig();
  const lista = useRef(null);
  useEffect(() => { const el = lista.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs, pensando, erroEnvio]);
  // só a leitura inicial entra em cascata; mensagem nova entra na hora
  const entra = i => (calmo ? {} : {
    initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 },
    transition: { duration: 0.25, delay: i < base ? Math.min(i, 10) * 0.04 : 0 },
  });

  if (semAlvo) {
    return (
      <div className="conversa-mensagens" ref={lista} role="log" aria-live="polite">
        {erroFila ? (
          <div className="cv-alerta" role="alert">
            <p>Não deu para ler a lista de vídeos: {erroFila}</p>
            <button type="button" className="bt bt-pequeno" onClick={aoTentarFila}>Tentar de novo</button>
          </div>
        ) : filaCarregando ? (
          <p className="texto-p" role="status">Lendo os seus vídeos…</p>
        ) : (
          <div className="vazio cv-vazio">
            <h3>Escolha um vídeo</h3>
            <p>{temProjetos
              ? "Escolha acima o vídeo sobre o qual quer conversar. A Motor MORPH olha o estado dele e sugere o próximo passo; nada roda sem o seu clique."
              : "Ainda não há vídeos. Crie um e depois converse com a Motor MORPH sobre ele."}</p>
            {!temProjetos && <a className="bt bt-pequeno" href={hrefDe("/novo/longo")}>Novo vídeo</a>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="conversa-mensagens" ref={lista} role="log" aria-live="polite" aria-busy={carregando || pensando}>
      {erroCarga && (
        <div className="cv-alerta" role="alert">
          <p>Não deu para abrir a conversa: {erroCarga}</p>
          <button type="button" className="bt bt-pequeno" onClick={aoTentar} disabled={carregando}>Tentar de novo</button>
        </div>
      )}
      {carregando && !msgs.length && <p className="texto-p" role="status">Abrindo a conversa…</p>}
      {!carregando && !erroCarga && !msgs.length && (
        <FalaDaMotorMorph {...entra(0)}>
          <div className="msg-bolha"><p>{projeto
            ? "Me conta o que você quer neste vídeo. Eu olho o estado do projeto e sugiro o próximo passo; nada roda sem o seu clique."
            : "Me conta o que você quer aqui. Nada roda sem o seu clique."}</p></div>
        </FalaDaMotorMorph>
      )}
      {msgs.map((m, i) => (m.quem === "voce" ? (
        <motion.div key={i} className="msg msg-voce" {...entra(i)}>
          <div className="msg-corpo"><div className="msg-bolha"><p>{String(m.texto ?? "")}</p></div></div>
        </motion.div>
      ) : (
        <FalaDaMotorMorph key={i} {...entra(i)}>
          <div className="msg-bolha">
            <p>{String(m.texto ?? "")}</p>
            <AcoesDaMensagem acoes={m.acoes} projeto={projeto} ir={ir} aoTirar={() => aoTirarAcoes(i)} aoProduziu={aoProduziu} />
          </div>
          {m.ia && <span className="msg-hora">{m.ia}{m.segundos ? `, ${String(m.segundos).replace(".", ",")} s` : ""}</span>}
        </FalaDaMotorMorph>
      )))}
      {pensando && (
        <FalaDaMotorMorph>
          <div className="msg-bolha"><p className="cv-pensando" role="status">Pensando…</p></div>
        </FalaDaMotorMorph>
      )}
      {erroEnvio && (
        <FalaDaMotorMorph>
          <div className="msg-bolha cv-erro" role="alert"><p>{erroEnvio}</p></div>
        </FalaDaMotorMorph>
      )}
    </div>
  );
}

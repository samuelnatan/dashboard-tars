// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { TriangleAlert as AlertTriangle, Bot, Check, Circle, Plug, RefreshCw } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { cascata, estaConectada, horaDe, instalar, suave } from "./dadosCerebros.js";

const FALTA = "Falta construir: validação do plugue em passos (ler instruções, listar, criar e apagar um rascunho de teste)";
const ICONE = { ok: [Check, "cb-ok", "feito"], x: [AlertTriangle, "cb-at", "atenção"], "": [Circle, "cb-neutro", "ainda não"] };

function Passo({ e, children }) {
  const [Ico, cls, txt] = ICONE[e];
  return (
    <li>
      <Ico className={"ico ico-p " + cls} aria-hidden="true" />
      <span><span className="cb-oculto">{txt}: </span>{children}</span>
    </li>
  );
}

export default function CerebrosAlvo({ alvo, g, pr, i, menos, aoInstalado }) {
  const [k, n, q] = alvo;
  const avisar = useAvisar();
  const [confirmar, setConfirmar] = useState(false);
  const [rodando, setRodando] = useState(false);
  const inst = !!g.instalado[k], on = estaConectada(g, n), desde = horaDe(g.ultimo), tem = !!pr[k];

  async function sim() {
    setRodando(true);
    try {
      const r = await instalar(k);
      avisar("✓ " + (r.aviso || "Plugue instalado."));
    } catch (e) {
      avisar(e.message, "erro");
    } finally {
      setRodando(false);
      setConfirmar(false);
      aoInstalado();
    }
  }

  return (
    <motion.article className={"cartao compacto cb-alvo" + (inst || on ? " cb-on" : "")} {...cascata(menos, i)}>
      <div className="cb-alvo-cab">
        <span className="cb-tile"><Bot className="ico" aria-hidden="true" /></span>
        <div className="cb-alvo-nome">
          <h3 className="cb-subtitulo">{n}</h3>
          <span className="texto-p">{q}</span>
        </div>
        {(inst || on) && <span className="selo selo-ok">{on ? "Ligado agora" : "Plugue instalado"}</span>}
      </div>

      <ol className="cb-passos">
        <Passo e={tem ? "ok" : "x"}>{tem ? "Programa encontrado neste PC" : "Programa não encontrado neste PC"}</Passo>
        {k === "claude"
          ? <Passo e="">Plugue: o Claude Code não deixa conferir daqui</Passo>
          : <Passo e={inst ? "ok" : ""}>{inst ? "Plugue instalado na configuração" : "Plugue ainda não instalado"}</Passo>}
        <Passo e={on ? "ok" : ""}>{on ? `Ligado ao MOTOR MORPH agora${desde ? " · " + desde : ""}` : "Não está ligado ao MOTOR MORPH agora"}</Passo>
        <Passo e="">Leu as instruções da Motor MORPH</Passo>
        <Passo e="">Listou os seus projetos</Passo>
        <Passo e="">Criou e apagou um rascunho de teste</Passo>
      </ol>

      {!tem && <p className="texto-p">{n} não encontrado neste PC: instale o programa para gravar o plugue nele.</p>}

      <div className="cb-acoes">
        <AnimatePresence initial={false} mode="wait">
          {confirmar ? (
            <motion.div key="confirma" className="cb-confirma" {...suave(menos)}>
              <p>Gravar o plugue do MOTOR MORPH na configuração do {n}? Uma cópia de segurança da configuração dele é feita antes.</p>
              <div className="fila">
                <button type="button" className="bt bt-principal bt-pequeno" onClick={sim} disabled={rodando}>
                  {rodando ? "Instalando…" : "Sim, instalar"}
                </button>
                <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirmar(false)} disabled={rodando} autoFocus>Não</button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="botoes" className="fila" {...suave(menos)}>
              <button type="button" className={inst ? "bt bt-pequeno" : "bt bt-principal bt-pequeno"} onClick={() => setConfirmar(true)}
                disabled={!tem} title={tem ? undefined : `${n} não encontrado neste PC`}>
                <Plug className="ico ico-p" aria-hidden="true" />{inst ? "Instalar de novo" : "Instalar o plugue"}
              </button>
              <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true" title={FALTA}>
                <RefreshCw className="ico ico-p" aria-hidden="true" />Validar<span className="selo selo-breve">em breve</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

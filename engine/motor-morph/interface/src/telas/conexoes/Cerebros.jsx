// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { TriangleAlert as AlertTriangle, Info, RefreshCw } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { ALVOS, carregar } from "./dadosCerebros.js";
import CerebrosLogin from "./CerebrosLogin.jsx";
import CerebrosAlvo from "./CerebrosAlvo.jsx";
import CerebrosUso from "./CerebrosUso.jsx";
import CerebrosPlugue from "./CerebrosPlugue.jsx";
import "../../estilo/conexoes-cerebros.css";

// t24 · IAs conectadas: abrir a tela só lê (GET); instalar e mudar o modo são sempre um botão
export default function Cerebros() {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [lido, setLido] = useState("");
  const vivo = useRef(true);
  const menos = useReducedMotionConfig();

  const recarregar = useCallback(async () => {
    setLendo(true);
    try {
      const r = await carregar();
      if (vivo.current) {
        setD(r); setErro("");
        setLido(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      }
    } catch (e) {
      if (vivo.current) setErro(e.message || String(e));
    } finally {
      if (vivo.current) setLendo(false);
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    recarregar();
    return () => { vivo.current = false; };
  }, [recarregar]);

  return (
    <div className="cb-tela">
      <header className="topo-tela">
        <div>
          <span className="rotulo cb-rotulo">Ajustes · Conexões</span>
          <h1 className="titulo-cursivo">IAs conectadas</h1>
          <p className="subtitulo">Outras IAs podem usar o MOTOR MORPH por um plugue (a ligação MCP). Aqui você instala, confere e vê o que cada uma fez.</p>
        </div>
        <div className="fila">
          <span className="texto-p" role="status">{lendo ? "Lendo…" : lido ? `Lido às ${lido}` : ""}</span>
          <button type="button" className="bt bt-pequeno" onClick={recarregar} disabled={lendo}>
            <RefreshCw className="ico ico-p" />Atualizar
          </button>
        </div>
      </header>

      <nav className="abas aba-desliza cb-abas" aria-label="Conexões">
        <a href={hrefDe("/conexoes")} className="aba">Conexões e APIs</a>
        <a href={hrefDe("/conexoes/cerebros")} className="aba ativo" aria-current="page">
          IAs conectadas
          <motion.span layoutId="cb-aba-risco" className="aba-risco" />
        </a>
      </nav>

      <div className="cb-faixa">
        <Info className="ico" aria-hidden="true" />
        <p><strong>O que esta tela faz:</strong> mostra o login de cada IA, instala o plugue do MOTOR MORPH nelas e conta o que elas fizeram. Abrir a tela não instala nem testa nada.</p>
      </div>

      {erro && (
        <div className="cb-erro" role="alert">
          <AlertTriangle className="ico" aria-hidden="true" />
          <p>Não deu para ler as IAs conectadas: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregar} disabled={lendo}>Tentar de novo</button>
        </div>
      )}

      {!d && !erro && <p className="texto-p" role="status">Carregando as IAs conectadas…</p>}

      {d && (
        <>
          <section className="cb-secao" aria-labelledby="cb-t-login">
            <div className="cb-secao-cab">
              <h2 className="titulo-secao" id="cb-t-login">Login de cada IA</h2>
              <p className="texto-p">Quais IAs estão instaladas neste PC.</p>
            </div>
            <CerebrosLogin pr={d.pr} lendo={lendo} aoProcurar={recarregar} menos={menos} />
          </section>

          <section className="cb-secao" aria-labelledby="cb-t-plugue" data-fn="cx_plugue">
            <div className="cb-secao-cab">
              <h2 className="titulo-secao" id="cb-t-plugue">O plugue em cada IA</h2>
              <p className="texto-p">Instale o plugue e confira se a IA está ligada ao MOTOR MORPH agora.</p>
            </div>
            <div className="cb-alvos">
              {ALVOS.map((a, i) => (
                <CerebrosAlvo key={a[0]} alvo={a} g={d.g} pr={d.pr} i={i} menos={menos} aoInstalado={recarregar} />
              ))}
            </div>
          </section>

          <section className="cb-secao" aria-labelledby="cb-t-uso" data-fn="cx_ias_conectadas">
            <div className="cb-secao-cab">
              <h2 className="titulo-secao" id="cb-t-uso">O que elas podem fazer e o que fizeram</h2>
              <p className="texto-p">O que uma IA ligada pelo plugue consegue pedir ao MOTOR MORPH.</p>
            </div>
            <CerebrosUso g={d.g} menos={menos} aoMudou={recarregar} />
          </section>

          <section className="cb-secao" aria-labelledby="cb-t-outra">
            <div className="cb-secao-cab">
              <h2 className="titulo-secao" id="cb-t-outra">Instalar o plugue em outra IA</h2>
              <p className="texto-p">Cole na configuração de MCP da IA. Depois peça para ela se conectar ao MOTOR MORPH.</p>
            </div>
            <CerebrosPlugue g={d.g} menos={menos} />
          </section>
        </>
      )}
    </div>
  );
}

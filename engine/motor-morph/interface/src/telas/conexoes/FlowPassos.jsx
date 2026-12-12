// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Copy, LogIn, RefreshCw } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { CarregarExtensao, JanelaConectar } from "../fila/NavConexao.jsx";
import { codigoDe } from "../fila/dados.js";
import { S } from "./servicos.js";
import { flowPassos } from "./flowPassos.js";

const SELO = { feito: ["selo selo-ok", "feito"], falta: ["selo selo-breve", "falta"], nao_deu: ["selo selo-atraso", "não deu"] };

// os 5 passos do Flow com o estado real; cada botão faz a ação ali mesmo (as mesmas ações da linha "Google Flow")
export default function FlowPassos({ nav, testes, acoes, avisar }) {
  const [janela, setJanela] = useState(false);
  const [inst, setInst] = useState(null);  // o que "Verificar extensão instalada" achou: decide o selo do passo 3
  const passos = flowPassos(nav, testes.flow, inst), testando = testes.flow === "testando";
  const botao = {
    entrar: <button type="button" className="bt bt-pequeno" onClick={() => acoes.entrar(S.flow)}><LogIn className="ico ico-p" />Entrar no Flow</button>,
    conferir: <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => acoes.testar(S.flow)} disabled={testando}><RefreshCw className="ico ico-p" />{testando ? "Conferindo…" : "Conferir login"}</button>,
    extensao: <CarregarExtensao nav={nav} avisar={avisar} aoVerificar={setInst} />,
    conectar: <button type="button" className="bt bt-pequeno" onClick={() => setJanela(true)} data-fn="fi_navegador"><Copy className="ico ico-p" />Conectar a extensão</button>,
    fila: <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/navegador")}>Aceite do risco e ritmo</a>,
  };
  return (
    <div className="pilha" data-fn="cx_flow_passos">
      <ol className="cx-flow-passos">
        {passos.map(p => (
          <li key={p.id}>
            <div className="fila"><strong>{p.titulo}</strong><span className={SELO[p.estado][0]}>{SELO[p.estado][1]}</span></div>
            <p className="texto-p">{p.texto}</p>
            {(p.estado !== "feito" || p.id === "extensao") && botao[p.id]}
          </li>
        ))}
      </ol>
      <p className="texto-p">Os passos 1 e 2 valem para conferir o login, gerar à mão e trocar marca d'água; a fila (passos 3 a 5) usa o login do navegador onde a extensão está.</p>
      <p className="texto-p cx-atencao">Ainda não conferido no Flow de verdade neste PC: o passo a passo mostra o que o MOTOR MORPH consegue ver, não que o Flow gerou uma imagem.</p>
      {janela && <JanelaConectar nav={nav} codigo={codigoDe(nav)} avisar={avisar} aoFechar={() => setJanela(false)} />}
    </div>
  );
}

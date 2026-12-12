// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Bot, Lock } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { LOGINS, cascata } from "./dadosCerebros.js";
import { Login } from "../cerebro/Contas.jsx";

// o estado do login e o "Entrar de novo" são os mesmos de Personalizar inteligência; senha e token nunca passam por aqui
export default function CerebrosLogin({ pr, lendo, aoProcurar, menos }) {
  return (
    <div className="cartao compacto">
      <div className="linhas cb-linhas">
        {LOGINS.map(([k, n], i) => (
          <motion.div key={k} className="linha" {...cascata(menos, i)}>
            <span className="cb-tile"><Bot className="ico" aria-hidden="true" /></span>
            <div className="linha-texto">
              <div className="linha-titulo">{n}</div>
              <div className="linha-meta">
                {pr[k] ? "Programa encontrado neste PC" : "Não encontrado neste PC"}
              </div>
            </div>
            <div className="linha-fim">
              {pr[k] ? (
                <Login k={k} />
              ) : (
                <>
                  <span className="selo selo-breve">não instalado</span>
                  <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoProcurar} disabled={lendo}>Procurar de novo</button>
                </>
              )}
            </div>
          </motion.div>
        ))}
      </div>
      <p className="texto-p cb-dica">
        <Lock className="ico ico-p" aria-hidden="true" />
        <span>O login é sempre na janela da própria IA. O MOTOR MORPH nunca pede nem guarda a sua senha. <a href={hrefDe("/inteligencia")}>Abrir Personalizar inteligência</a></span>
      </p>
    </div>
  );
}

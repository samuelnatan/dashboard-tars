// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion } from "motion/react";
import { Cpu, KeyRound, ShieldCheck } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { api } from "../../api.js";
import { MODELOS_CLAUDE, PROGRAMAS, confirmar, entrar, listaValidar, lojaAV, lojaLogin, nomeCer, nomeOp, useLoja, verificarLogin } from "./dados.js";
import { lerModelos } from "../conexoes/dados.js";
import { Breve, IaIco, useEntrada } from "./comum.jsx";

const ESTADO_L = { conectado: ["selo-ok", "conectado"], vencido: ["selo-atraso", "login vencido"], nao_instalado: ["selo-breve", "não instalado"],
  erro: ["selo-atraso", "não respondeu"], testando: ["", "verificando…"], esperando: ["selo-atraso", "esperando você entrar…"] };

// também usado na tela IAs conectadas (telas/conexoes/CerebrosLogin.jsx)
export function Login({ k }) {
  const login = useLoja(lojaLogin)[k], avisar = useAvisar();
  const [cls, txt] = ESTADO_L[login ? login.estado : ""] || ["selo-breve", "não verificado"];
  const ocupado = !!login && ["testando", "esperando"].includes(login.estado);
  return (
    <span className="cb-login">
      <span className={"selo " + cls} title={login && login.msg ? login.msg : undefined}>{txt}</span>
      <button type="button" className="bt bt-pequeno bt-fantasma" disabled={ocupado} onClick={() => verificarLogin(k)} title={ocupado ? "Espere: já estou conferindo." : "Só confere o login que já existe no programa."}>Verificar login</button>
      {(!login || ["vencido", "erro", "esperando"].includes(login.estado)) && (
        <button type="button" className="bt bt-pequeno" onClick={() => entrar(k, avisar)} title="Abre o login do próprio programa. Grátis: usa a sua assinatura, o MOTOR MORPH não cobra.">Entrar na minha conta</button>
      )}
    </span>
  );
}

export default function Contas({ c, recarregar }) {
  const av = useLoja(lojaAV), login = useLoja(lojaLogin), avisar = useAvisar(), entrada = useEntrada();
  const [validando, setValidando] = useState(false);
  const pr = c.inteligencia.programas || {};
  const [serv, setServ] = useState("opencode");
  const [lista, setLista] = useState(null);
  const [listando, setListando] = useState(false);
  const [erroLista, setErroLista] = useState("");
  const ver = async () => {
    setListando(true); setErroLista(""); setLista(null);
    try { const r = await lerModelos(serv); setLista(r.modelos || []); }
    catch (e) { setErroLista(e.message || String(e)); }
    finally { setListando(false); }
  };
  const [trocando, setTrocando] = useState(false);
  // testa de verdade (pergunta curta) e só grava o modelo padrão se ele respondeu: o que o plano não tem fica como estava
  const trocarModelo = async v => {
    setTrocando(true);
    try {
      const [r] = await confirmar([{ funcao: "escrita", modelo: v, nome: nomeOp(v) }]);
      if (!r || !r.ok) { avisar(`${nomeOp(v)} não respondeu. Não mudei nada.`, "erro"); return; }
      await api("/api/config", { modelo_llm: v });
      if (recarregar) recarregar();
    } catch (e) { avisar(e.message, "erro"); } finally { setTrocando(false); }
  };
  const validar = async () => {
    setValidando(true);
    try { await confirmar(listaValidar(c)); } catch (e) { avisar(e.message, "erro"); } finally { setValidando(false); }
  };
  return (
    <section className="cartao" aria-labelledby="cb-titulo-contas" data-fn="ce_validar">
      <div className="cartao-cab">
        <div className="cb-cartao-titulo"><ShieldCheck className="ico" aria-hidden="true" /><h2 className="titulo-secao" id="cb-titulo-contas">Suas contas</h2></div>
        <button type="button" className="bt bt-pequeno" onClick={validar} disabled={validando} data-fn="ce_validar" title={validando ? "Espere: os testes estão rodando." : "Faz uma pergunta curta a cada IA instalada. Gasta um pouquinho da cota e só roda quando você clica."}>
          <ShieldCheck className="ico ico-p" aria-hidden="true" />{validando ? "Testando…" : "Testar minhas IAs (gasta um pouquinho da cota)"}
        </button>
      </div>

      <div className="linhas">
        {PROGRAMAS.map((k, i) => {
          const t = av.find(a => a.prog === k && a.estado !== "testando");
          return (
            <motion.div key={k} className="linha" {...entrada(i)}>
              <span className="cb-funcao-ico"><IaIco k={k} /></span>
              <div className="linha-texto">
                <div className="linha-titulo">{nomeCer(k)}</div>
                <div className="linha-meta">{pr[k] ? "encontrado neste PC" : "não instalado"}</div>
              </div>
              <div className="linha-fim cb-fim-quebra">
                {!login[k] && (t
                  ? <span className={"selo " + (t.estado === "ok" ? "selo-ok" : "selo-atraso")} title={t.msg}>{t.msg.replace(/^[✓✗] /, "")}</span>
                  : <span className="selo selo-breve">ainda não testado</span>)}
                {pr[k] && <Login k={k} />}
              </div>
            </motion.div>
          );
        })}
        <div className="linha">
          <span className="cb-funcao-ico"><KeyRound className="ico" aria-hidden="true" /></span>
          <div className="linha-texto"><div className="linha-titulo">IA por chave de API</div><div className="linha-meta">As chaves ficam em Conexões, nunca nesta tela</div></div>
          <div className="linha-fim"><a className="bt bt-pequeno bt-fantasma" href={hrefDe("/conexoes/cerebros")}>Abrir Conexões</a></div>
        </div>
      </div>

      <div className="cb-modelo-linha" data-fn="ce_modelo_claude">
        <label className="cb-seletor">
          <span className="cb-rotulo-celula cb-rotulo-sempre">Modelo padrão do Claude</span>
          <select className="campo" value={c.modelo_llm || ""} disabled={trocando} onChange={e => trocarModelo(e.target.value)} data-fn="ce_claude_fable">
            {!c.modelo_llm && <option value="">ainda não disponível</option>}
            {MODELOS_CLAUDE.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </label>
        <span className="texto-p">Vale na hora para toda função que está em "Claude". No motion, o Claude é o recomendado.</span>
      </div>
      <div className="cb-modelo-linha" data-fn="ce_modelos_plano">
        <label className="cb-seletor">
          <span className="cb-rotulo-celula cb-rotulo-sempre">Modelos do seu plano</span>
          <select className="campo" value={serv} onChange={e => { setServ(e.target.value); setLista(null); setErroLista(""); }} aria-label="Programa para listar os modelos">
            <option value="opencode">OpenCode</option>
            <option value="antigravity">Antigravity</option>
          </select>
        </label>
        <button type="button" className="bt bt-pequeno" onClick={ver} disabled={listando}>{listando ? "Buscando…" : "Ver modelos"}</button>
      </div>
      {erroLista && <p className="texto-p cb-nota cb-nota-coral" role="alert">{erroLista}</p>}
      {lista && (lista.length
        ? <ul className="cb-cartao-lista cb-modelos" aria-label="Modelos da conta" tabIndex={0}>{lista.map(m => <li key={m}>{m}</li>)}</ul>
        : <p className="texto-p cb-nota">O programa não devolveu nenhum modelo. Confira se ele está instalado e com o login feito.</p>)}
      <p className="texto-p cb-nota">O Codex não lista modelos: sem escolha, ele usa o padrão da sua conta.</p>

      <div className="linhas">
        <div className="linha em-breve" aria-disabled="true">
          <span className="cb-funcao-ico"><Cpu className="ico" aria-hidden="true" /></span>
          <div className="linha-texto"><div className="linha-titulo">Modelo local</div><div className="linha-meta">Sem login · roda na sua placa</div></div>
          <div className="linha-fim"><Breve /></div>
        </div>
      </div>
      <p className="texto-p cb-nota">Usa o login que já está em cada programa no seu PC. É grátis: usa a sua assinatura, o MOTOR MORPH não cobra. O teste é curto, gasta um pouquinho da cota e só roda quando você clica. A cota que resta os programas não informam. O MOTOR MORPH nunca pede nem guarda a sua senha.</p>
    </section>
  );
}

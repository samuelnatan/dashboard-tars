// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Check, Circle, CircleDot, X } from "lucide-react";
import { api } from "../../api.js";
import { hrefDe } from "../../rota.js";
import { CER, PARA, U, confirmar, corpoUmaIA, funcoes, nomeOp, principal, seg } from "./dados.js";
import { IaIco, useEntrada } from "./comum.jsx";
import AvisosTeste from "./AvisosTeste.jsx";
import "../../estilo/cerebro.css";

const ICO = { ok: Check, x: X, r: CircleDot };

export default function Configurar({ query, ir, config }) {
  const ia = query.get("ia") || "";
  const conhecido = !!CER[ia];
  const nome = conhecido ? CER[ia][0] : "";
  const entrada = useEntrada();
  const [passos, setPassos] = useState([]);
  const [fim, setFim] = useState(null);
  const [rodando, setRodando] = useState(false);
  const vivo = useRef(true);
  const lista = useRef([]);

  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  // sem a IA escolhida, volta para a escolha
  useEffect(() => { if (!conhecido) ir("/cerebro"); }, [conhecido, ir]);
  if (!conhecido) return null;

  const mostrar = () => { if (vivo.current) setPassos(lista.current.map(p => ({ ...p }))); };
  const passo = (t, e = "r", d = "", link = false) => { const p = { id: lista.current.length, t, e, d, link }; lista.current.push(p); mostrar(); return p; };
  const muda = (p, e, d, t) => { Object.assign(p, { e, d: d ?? p.d, t: t || p.t }); mostrar(); };

  // liga só no clique: faz um teste curto (gasta um pouco da cota da IA) e só então muda a configuração
  async function comecar() {
    setRodando(true); setFim(null); lista.current = []; mostrar();
    try {
      const c = await api("/api/config");
      const p1 = passo(`Procurando o ${nome} neste computador…`);
      if (!(c.inteligencia.programas || {})[ia]) {
        muda(p1, "x", ia === "claude" && c.inteligencia.claude_so_do_app ? c.inteligencia.claude_so_do_app : `instale o ${nome} e faça o login nele; depois volte aqui`, `${nome} não encontrado neste computador`);
        if (vivo.current) setFim({ ok: false });
        return;
      }
      const v = await api(`/api/inteligencia/versao/${U(ia)}`).catch(e => ({ ok: false, msg: e.message }));
      muda(p1, "ok", v.ok ? `o programa que você já usa · versão ${v.versao}` : `o programa que você já usa · não disse a versão (${v.msg || "sem resposta"})`,
        `${nome} encontrado neste computador${v.ok ? ` · ${v.versao}` : ""}`);
      if (ia !== "claude" && !PARA[ia]) throw new Error(`O ${nome} ainda não pode ser a IA de texto de tudo. Escolha as funções em Personalizar inteligência.`);
      // primeiro o teste, depois a gravação: se o teste falhar, nada muda na configuração que já funcionava
      const p2 = passo(`Teste curto: o ${nome} respondeu? (gasta um pouquinho da cota dele)`);
      const [r] = await confirmar([{ funcao: "escrita", modelo: ia, nome }]);
      if (!r.ok) {
        muda(p2, "x", `${r.msg || "sem resposta"} · Não mudei nada: o MOTOR MORPH continua com a IA que estava antes.`, `Teste: ${nome} não respondeu`);
        if (vivo.current) setFim({ ok: false });
        return;
      }
      muda(p2, "ok", `${seg(r.segundos)} s · com o login que já está no PC`, `Teste: ${nome} respondeu`);
      const p3 = passo("Ligando o MOTOR MORPH a ele");
      await api("/api/config", corpoUmaIA(ia));
      muda(p3, "ok", ia === "claude" ? "todas as funções no Claude" : "Claude de reserva quando a cota acabar", `${nome} ligado em todas as funções que ele faz`);
      if (config && config.recarregar) config.recarregar();
      // plugue do MOTOR MORPH: só mostra; instalar mexe na configuração do outro programa e é por clique seu
      const g = await api("/api/ia-guia").catch(() => null), inst = !!(g && g.instalado && g.instalado[ia]);
      passo(inst ? `Plugue do MOTOR MORPH já instalado no ${nome}` : `Plugue do MOTOR MORPH (para o ${nome} operar o MOTOR MORPH)`, inst ? "ok" : "",
        inst ? "a ligação MCP já está na configuração dele" : "", !inst);
      const n = await api("/api/config");
      if (vivo.current) setFim({ ok: r.ok, pronto: true, linhas: funcoes(n).map(f => [String(f.nome || f.id).replace(/ \(.*/, ""), principal(n, f) ? nomeOp(principal(n, f)) : "desligado"]) });
    } catch (e) {
      passo(e.message, "x");
      if (vivo.current) setFim({ ok: false });
    } finally {
      if (vivo.current) setRodando(false);
    }
  }

  return (
    <div className="cb-col">
      <header className="topo-tela">
        <div className="cb-titulo-bloco">
          <span className="rotulo">Ajustes · IA de texto</span>
          <h1 className="titulo-cursivo">O {nome} como IA de texto</h1>
          <p className="subtitulo">Eu ligo o {nome} e me ajusto a ele. Voz e montagem continuam na placa de vídeo.</p>
        </div>
      </header>

      <section className="cartao" aria-labelledby="cb-titulo-config" data-fn="ce_escolher">
        <div className="cartao-cab">
          <div className="cb-cartao-titulo"><IaIco k={ia} /><h2 className="titulo-secao" id="cb-titulo-config">Configurando a IA de texto</h2></div>
        </div>

        {!passos.length && !rodando && (
          <div className="cb-comecar">
            <p className="texto-2">Você escolheu o {nome}. Eu procuro o programa neste computador, faço um teste curto (gasta um pouquinho da cota dele) e, se ele responder, ligo o MOTOR MORPH a ele. É grátis: usa a sua assinatura, o MOTOR MORPH não cobra.</p>
            <div className="cb-acoes">
              <button type="button" className="bt bt-principal" onClick={comecar} {...(ia === "codex" ? { "data-fn": "ce_codex" } : {})}>Testar e usar o {nome} (grátis: usa a sua assinatura, o MOTOR MORPH não cobra)</button>
              <a className="bt" href={hrefDe("/cerebro")}>Escolher outro</a>
            </div>
          </div>
        )}

        <ol className="cb-passos" aria-live="polite" data-fn="configurar_ia_testa_antes">
          {passos.map((p, i) => {
            const I = ICO[p.e] || Circle;
            const cab = <><I className="ico ico-p" aria-hidden="true" /><span>{p.t}</span></>;
            return (
              <motion.li key={p.id} className={"cb-passo cb-passo-" + (p.e || "vazio")} {...entrada(i)}>
                {p.d || p.link ? (
                  <details open={p.e === "x" || undefined}>
                    <summary>{cab}</summary>
                    <div className="cb-passo-d">
                      {p.d}
                      {p.link && <>opcional: <a href={hrefDe("/conexoes/cerebros")}>instalar em IAs conectadas</a> (faz cópia da configuração antiga)</>}
                    </div>
                  </details>
                ) : <div className="cb-passo-cab">{cab}</div>}
              </motion.li>
            );
          })}
        </ol>

        <AvisosTeste />

        {fim && fim.pronto && (
          <div className="cb-resumo-ia">
            <b>Com o {nome} como IA de texto</b>
            <div className="linhas">
              {fim.linhas.map(([f, m]) => <div key={f} className="cb-resumo-linha"><span>{f}</span><b>{m}</b></div>)}
              <div className="cb-resumo-linha"><span>Voz</span><b>motor de voz do MOTOR MORPH, na placa (não muda)</b></div>
              <div className="cb-resumo-linha"><span>Montagem</span><b>placa de vídeo (não muda)</b></div>
            </div>
            <p className="texto-2" role="status">{fim.ok ? `Pronto. O ${nome} é a IA de texto. O símbolo dele fica no canto da conversa o tempo todo.` : `O ${nome} não respondeu e nada foi mudado. Entre na conta dele e tente de novo.`}</p>
          </div>
        )}
        {fim && (
          <div className="cb-acoes">
            {fim.pronto && <a className="bt bt-principal" href={hrefDe("/")}>Continuar</a>}
            {!fim.pronto && <button type="button" className="bt" onClick={comecar} disabled={rodando}>Tentar de novo</button>}
            <a className="bt" href={hrefDe("/cerebro")}>Escolher outro</a>
            {!fim.pronto && <a className="bt bt-fantasma" href={hrefDe("/inteligencia")}>Personalizar inteligência</a>}
          </div>
        )}
      </section>
      <p className="texto-p cb-nota">Login e chaves ficam nos próprios programas. O MOTOR MORPH nunca pede a sua senha.</p>
    </div>
  );
}

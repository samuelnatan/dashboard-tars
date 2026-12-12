// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { api } from "../../api.js";
import { ALVOS, PEDIDO } from "./servicos.js";
import { hrefDe } from "../../rota.js";

const FALTA = "Falta construir: validação do plugue em passos (ler instruções, listar, criar e apagar um rascunho de teste)";
const hhmm = t => new Date(t * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const PODE = [["Ver projetos e estado", "sim", ""], ["Criar projeto e escrever roteiro", "sim", ""],
  ["Mandar produzir (usa a placa de vídeo)", "sim · entra na fila da placa sem pedir o seu OK", "cx-atencao"],
  ["Publicar ou apagar vídeo", "nunca (não existe ferramenta)", "cx-atencao"]];

export default function OutrasIAs({ config }) {
  const [g, setG] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [pedindo, setPedindo] = useState("");  // qual IA está esperando o "Sim, gravar"

  const ler = useCallback(() => api("/api/ia-guia").then(r => { setG(r); setErro(""); }).catch(e => setErro(e.message || String(e))), []);
  useEffect(() => { ler(); }, [ler]);

  if (erro || !g) return (
    <div className="cartao compacto">
      {erro ? <p className="cx-erro" role="alert">Não deu para ler as IAs conectadas: {erro}</p> : <p className="texto-p">carregando…</p>}
      <div className="fila">
        <a className="bt bt-pequeno" href={hrefDe("/conexoes/cerebros")} data-fn="cx_ias_conectadas">IAs conectadas</a>
        <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/conexoes/cerebros")} data-fn="cx_plugue">Instalar o plugue em outra IA</a>
      </div>
    </div>
  );

  const pr = (config.inteligencia && config.inteligencia.programas) || {};
  const inst = g.instalado || {};
  const desde = g.ultimo ? hhmm(g.ultimo) : "";
  const conectada = n => g.conectada && String(g.cliente || "").toLowerCase().includes(n.split(" ")[0].toLowerCase());
  const args = g.args || [];
  const json = JSON.stringify({ mcpServers: { motor_morph: { command: g.comando, args } } }, null, 2);
  const toml = `[mcp_servers.motor_morph]\ncommand = '${g.comando}'\nargs = [ ${args.map(a => `'${a}'`).join(", ")} ]`;
  const tarefas = g.tarefas || [];

  const copiar = async (texto, msg) => {
    try { await navigator.clipboard.writeText(texto); setAviso({ ok: true, texto: msg }); }
    catch (e) { setAviso({ ok: false, texto: "Não deu para copiar: " + (e.message || e) }); }
  };
  const instalar = async k => {  // só depois do "Sim, gravar" (a confirmação é na própria tela, em dois toques)
    setPedindo("");
    setOcupado(k);
    try { const r = await api("/api/ia-guia/instalar", { alvo: k }); setAviso({ ok: true, texto: r.aviso || "Plugue instalado." }); }
    catch (e) { setAviso({ ok: false, texto: e.message || String(e) }); }
    finally { setOcupado(""); ler(); }
  };
  const escrever = async () => {
    try { await api("/api/ia-guia/modo", { escreve: !g.escreve }); ler(); }
    catch (e) { setAviso({ ok: false, texto: e.message || String(e) }); }
  };

  return (
    <>
      {aviso && <p className={aviso.ok ? "cx-aviso" : "cx-aviso erro"} role={aviso.ok ? "status" : "alert"}>{aviso.texto}</p>}
      <div className="duas">
        <div className="cartao compacto">
          <h3 className="sub-titulo">O plugue em cada IA</h3>
          <div className="linhas">
            {ALVOS.map(([k, n, q]) => (
              <div className="linha" key={k}>
                <div className="linha-texto">
                  <div className="linha-titulo">{n}</div>
                  <div className="linha-meta" title={q}>{q}</div>
                  <div className="linha-meta">{pr[k] ? "Programa encontrado neste PC" : "Programa não encontrado neste PC"}
                    {" · "}{k === "claude" ? "plugue: o Claude Code não deixa conferir daqui" : inst[k] ? "plugue instalado" : "plugue ainda não instalado"}
                    {" · "}{conectada(n) ? `ligado ao MOTOR MORPH agora${desde ? " · " + desde : ""}` : "não está ligado agora"}</div>
                </div>
                <div className="linha-fim">
                  {pedindo === k ? (
                    <>
                      <span className="texto-p" role="alert">Gravar o plugue do MOTOR MORPH na configuração do {n}? Uma cópia de segurança dela é feita antes.</span>
                      <button type="button" className="bt bt-pequeno" onClick={() => instalar(k)}>Sim, gravar</button>
                      <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setPedindo("")}>Não</button>
                    </>
                  ) : (
                    <button type="button" className={inst[k] ? "bt bt-fantasma bt-pequeno" : "bt bt-pequeno"} onClick={() => setPedindo(k)}
                      disabled={!pr[k] || ocupado === k} title={pr[k] ? undefined : `${n} não encontrado neste PC`}>{inst[k] ? "Instalar de novo" : "Instalar o plugue"}</button>
                  )}
                  <button type="button" className="bt bt-fantasma bt-pequeno" disabled title={FALTA}>Validar</button>
                </div>
              </div>
            ))}
          </div>
          <a className="link-ext" href={hrefDe("/conexoes/cerebros")} data-fn="cx_ias_conectadas"><ExternalLink className="ico ico-p" />Ver o login de cada IA</a>
          <div className="divisor" />
          <div className="pilha cx-plugue" data-fn="cx_plugue">
            <div>
              <h3 className="sub-titulo">Instalar o plugue em outra IA</h3>
              <p className="texto-p">Cole na configuração de MCP da IA. Depois peça para ela se conectar ao MOTOR MORPH.</p>
            </div>
            <div className="fila">
              <button type="button" className="bt bt-pequeno" onClick={() => copiar(json, "JSON copiado.")}><Copy className="ico ico-p" />Copiar JSON</button>
              <button type="button" className="bt bt-pequeno" onClick={() => copiar(toml, "TOML copiado.")}><Copy className="ico ico-p" />Copiar TOML</button>
              <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => copiar(PEDIDO, "Pedido copiado: cole na sua IA e complete com o tema.")}><Copy className="ico ico-p" />Copiar o pedido</button>
            </div>
            <details className="cx-cod-detalhes">
              <summary>Ver o texto do plugue</summary>
              <span className="rotulo">JSON (Antigravity e parecidos)</span>
              <textarea className="campo cx-cod" rows={7} readOnly value={json} aria-label="Plugue em JSON" />
              <span className="rotulo">TOML (Codex)</span>
              <textarea className="campo cx-cod" rows={3} readOnly value={toml} aria-label="Plugue em TOML" />
              <p className="texto-p">Instruções que a IA recebe: {g.instrucoes || "ainda não disponível"}</p>
            </details>
          </div>
        </div>

        <div className="cartao compacto" data-fn="cx_ias_conectadas">
          <h3 className="sub-titulo">IAs conectadas</h3>
          <span className="rotulo">O que elas podem fazer</span>
          <ul className="cx-lista-dados">
            {PODE.map(([t, r, c]) => <li key={t}><span>{t}</span><b className={c}>{r}</b></li>)}
          </ul>
          <div className="cx-escreve">
            <span className="texto-p">A IA conectada escreve roteiro, revisão e direção</span>
            <button type="button" className="liga" role="switch" aria-checked={!!g.escreve} aria-label="A IA conectada escreve os textos" onClick={escrever} />
          </div>
          <p className="texto-p">Ligado: os pedidos de texto viram tarefas para a IA conectada (bom quando a cota do Claude acabar). Desligado: vale o que está em Personalizar inteligência.</p>
          <span className="rotulo">O que elas fizeram</span>
          <ul className="cx-registro">
            {g.ultimo && <li>{desde} último contato · {g.cliente || "IA guia"}</li>}
            {tarefas.length ? tarefas.map((t, i) => (
              <li key={i}>{(t.criada || "").slice(11, 16)} {t.etapa}{t.projeto ? " · " + t.projeto : ""} · {t.estado === "pegada" ? "pegou a tarefa" : "esperando a IA"}</li>
            )) : <li>nenhuma tarefa esperando a IA guia</li>}
          </ul>
          <p className="texto-p">O histórico completo do que cada IA fez ainda não é guardado; aqui aparecem o último contato e as tarefas abertas.</p>
        </div>
      </div>
    </>
  );
}

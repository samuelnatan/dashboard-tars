// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { api } from "../api.js";
import { useAvisar } from "./avisos.jsx";
import Janela from "./Janela.jsx";
import { destinoDaAcao } from "./conversa/dados.js";
import { entrar } from "../telas/cerebro/dados.js";
import { ChatSuporte } from "../telas/ajustes/Suporte.jsx";

// Conserte o MOTOR MORPH (só na gratuita; motor_morph/nucleo/conserto.py): a conferência do PC só lendo, os consertos da lista
// fechada em cartões com Fazer e Pular, e o chat de suporte junto. Abre pelo botão da barra da esquerda e quando o chat
// sugere um conserto (AcoesDaMensagem). Nada roda sem o clique em Fazer.
export const abrirConserte = id => window.dispatchEvent(new CustomEvent("motor_morph:conserte", { detail: id || null }));

const ROTULO = { ok: "ok", atencao: "atenção", problema: "problema", nao_conferi: "não conferi" };

export default function Conserte({ ir }) {
  const avisar = useAvisar();
  const [aberta, setAberta] = useState(false);
  const [v, setV] = useState(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [pedidos, setPedidos] = useState([]);   // consertos esperando Fazer ou Pular
  const [pulados, setPulados] = useState([]);
  const [fazendo, setFazendo] = useState("");
  const [feitos, setFeitos] = useState({});     // id -> {ok, msg}

  const conferir = useCallback(async () => {
    setLendo(true);
    setErro("");
    try { setV(await api("/api/conserto")); } catch (e) { setErro(e.message || String(e)); } finally { setLendo(false); }
  }, []);
  const pedir = useCallback(id => {
    setPedidos(p => (p.includes(id) ? p : [...p, id]));
    setPulados(p => p.filter(x => x !== id));
  }, []);

  useEffect(() => {
    const abrir = ev => {
      setAberta(true);
      conferir();
      if (ev.detail) pedir(ev.detail);
    };
    window.addEventListener("motor_morph:conserte", abrir);
    return () => window.removeEventListener("motor_morph:conserte", abrir);
  }, [conferir, pedir]);

  // cada abertura começa limpa: cartão esquecido ou "feito" de horas atrás não volta
  const fechar = () => { setAberta(false); setPedidos([]); setPulados([]); setFeitos({}); };
  const consertos = (v && v.consertos) || {};
  const pular = id => { setPedidos(p => p.filter(x => x !== id)); setPulados(p => (p.includes(id) ? p : [...p, id])); };
  const fazer = async id => {
    setFazendo(id);
    try {
      let r;
      if (id === "entrar_ia") {  // a janela de login é a da tela IA de texto: depois de abrir, ela confere sozinha por 5 min
        const ia = ((v && v.itens) || []).find(i => i.id === "ia");
        const a = await new Promise(res => entrar((ia && ia.programa) || "claude", avisar, (ok, e) => res(ok || { erro: e })));
        if (a.erro) throw a.erro;
        r = { ok: true, msg: `${a.msg || "Abri a janela de login."} ${(consertos[id] && consertos[id].depois) || ""}`.trim() };
      } else {
        r = await api("/api/conserto/aplicar", { id });
      }
      setFeitos(f => ({ ...f, [id]: r }));
      setPedidos(p => p.filter(x => x !== id));
      if (!r.fechar) conferir();
    } catch (e) {
      setFeitos(f => ({ ...f, [id]: { ok: false, msg: e.message || String(e) } }));
    } finally { setFazendo(""); }
  };
  const abrirTela = valor => { fechar(); ir(destinoDaAcao({ tipo: "tela", valor }, null)); };
  const irFechando = destino => { fechar(); ir(destino); };  // botão de tela no chat: a janela não fica por cima da tela nova

  return (
    <AnimatePresence>
      {aberta && (
        <Janela key="conserte" titulo="Conserte o MOTOR MORPH" aoFechar={fechar}
          pe={<button type="button" className="bt" onClick={fechar}>Fechar</button>}>
          <div className="conserte" data-fn="conserte_o_motor_morph">
            <div className="conserte-cab">
              <p className="texto-2">Conferi o seu PC só lendo: nada foi mudado. Os consertos só rodam quando você clica em Fazer.</p>
              <button type="button" className="bt bt-pequeno" onClick={conferir} disabled={lendo}>{lendo ? "Conferindo…" : "Conferir de novo"}</button>
            </div>
            {erro && <p className="conserte-erro" role="alert">Não consegui conferir agora: {erro}</p>}
            {!v && lendo && <p className="texto-2" role="status">Conferindo o seu PC…</p>}
            {v && (
              <ul className="conserte-lista" aria-label="Conferência do PC">
                {v.itens.map(i => (
                  <li key={i.id} className={`conserte-item ${i.estado}`}>
                    <span className="conserte-estado">{ROTULO[i.estado] || i.estado}</span>
                    <div>
                      <strong>{i.titulo}</strong>
                      <p className="texto-2">{i.msg}</p>
                      {(i.conserto || i.tela) && (
                        <div className="msg-acoes">
                          {i.conserto && consertos[i.conserto] && (
                            <button type="button" className="bt bt-pequeno bt-principal" onClick={() => pedir(i.conserto)}>{consertos[i.conserto].titulo}</button>
                          )}
                          {i.tela && <button type="button" className="bt bt-pequeno" onClick={() => abrirTela(i.tela)}>Abrir IA de texto</button>}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {pedidos.map(id => {
              const c = consertos[id];
              if (!c) return null;
              return (
                <section key={id} className="conserte-cartao" aria-label={`Conserto: ${c.titulo}`} data-fn="conserte_consertos_confirmados">
                  <strong>{c.titulo}</strong>
                  <p><b>O que faz:</b> {c.faz}</p>
                  <p><b>Quanto demora:</b> {c.demora}</p>
                  <p><b>Dá para desfazer?</b> {c.desfazer}</p>
                  {id === "reparar_instalacao" && (
                    <p className="conserte-aviso" data-fn="conserte_reparar_instalacao">
                      Reparar a instalação fecha o MOTOR MORPH agora. Se houver vídeo sendo feito, espere terminar.
                    </p>
                  )}
                  <div className="msg-acoes">
                    <button type="button" className="bt bt-pequeno bt-principal" disabled={!!fazendo} onClick={() => fazer(id)}>
                      {fazendo === id ? "Fazendo…" : "Fazer"}
                    </button>
                    <button type="button" className="bt bt-pequeno bt-fantasma" disabled={!!fazendo} onClick={() => pular(id)}>Pular</button>
                  </div>
                </section>
              );
            })}
            {Object.entries(feitos).map(([id, r]) => (
              <p key={id} className={r.ok ? "conserte-feito" : "conserte-erro"} role="status">
                {(consertos[id] && consertos[id].titulo) || id}: {r.msg}
              </p>
            ))}
            {pulados.length > 0 && (
              <p className="texto-2">Ficou para depois: {pulados.map(id => (consertos[id] && consertos[id].titulo) || id).join(", ")}.</p>
            )}
            <div className="e-conversa-nova conserte-chat"><ChatSuporte ir={irFechando} /></div>
          </div>
        </Janela>
      )}
    </AnimatePresence>
  );
}

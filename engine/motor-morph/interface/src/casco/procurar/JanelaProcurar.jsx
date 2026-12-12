// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Search } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { useAvisar } from "../avisos.jsx";
import Janela from "../Janela.jsx";
import GrupoProcura from "./GrupoProcura.jsx";
import { TELAS_P, aprovarBloco, inicioDe, lerBlocos, ligarAutomatico, procurarNoServidor, projetoDaTela, semAcento } from "../conversa/dados.js";

const ESTADO_BLOCO = b => (b.estado === "pronto" && !b.decisao ? "esperando você" : b.decisao ? "aprovado" : b.estado === "produzindo" ? "produzindo" : b.estado || "");

export default function JanelaProcurar({ fila, ir, aoFechar }) {
  const avisar = useAvisar();
  const calmo = useReducedMotionConfig();
  const [id] = useState(projetoDaTela);
  const lista = fila && fila.dados ? fila.dados.projetos : null;
  const proj = id ? (lista || []).find(p => p.nome === id) : null;
  const [q, setQ] = useState("");
  const [blocos, setBlocos] = useState([]);
  const [erroBlocos, setErroBlocos] = useState("");
  const [r, setR] = useState(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [pergunta, setPergunta] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const busca = q.trim(), t = busca.toLowerCase();

  // dentro de um vídeo: os blocos dele e as ações que já existem na produção
  useEffect(() => {
    if (!id) return undefined;
    let vivo = true;
    lerBlocos(id).then(b => { if (vivo) setBlocos((b && b.ligado && b.blocos) || []); })
      .catch(e => { if (vivo) setErroBlocos(e.message || String(e)); });
    return () => { vivo = false; };
  }, [id]);

  useEffect(() => {
    setR(null);
    setErro("");
    if (busca.length < 2) return undefined;
    let vivo = true;
    const espera = setTimeout(() => {
      procurarNoServidor(busca).then(d => { if (vivo) setR(d); }).catch(e => { if (vivo) setErro(e.message || String(e)); });
    }, 200);
    return () => { vivo = false; clearTimeout(espera); };
  }, [busca, tentativa]);

  const bate = n => !t || semAcento(n).includes(semAcento(t));
  const esp = blocos.findIndex(b => b.estado === "pronto" && !["aprovado", "automatico"].includes(b.decisao));
  const acoes = [
    ...(id && esp >= 0 ? [{ tipo: "aprovar", nome: `Aprovar o bloco ${esp + 1}`, sub: "na produção",
      pergunta: `Aprovar o bloco ${esp + 1}? A montagem dele segue.`, sim: "Sim, aprovar" }] : []),
    ...(id && proj && !proj.automatico ? [{ tipo: "auto", nome: "Mudar para aprovar automaticamente", sub: "100% automático neste vídeo",
      pergunta: "Mudar este vídeo para 100% automático? Os próximos blocos são aprovados sozinhos.", sim: "Sim, mudar" }] : []),
    { tipo: "link", nome: "Trocar a IA de texto", caminho: "/inteligencia", sub: "Inteligência" },
    { tipo: "link", nome: "Trocar a voz", caminho: id ? `/p/${U(id)}/voz` : "/voz", sub: id ? "voz deste vídeo" : "Voz" },
  ].filter(a => bate(a.nome));
  const gBlocos = t ? blocos.map((b, k) => ({ nome: `Bloco ${k + 1}${b.ideia ? " · " + b.ideia : ""}`, caminho: `/p/${U(id)}/producao?b=${k + 1}`, sub: ESTADO_BLOCO(b) }))
    .filter(x => bate(x.nome)).slice(0, 6) : [];
  const gTelas = TELAS_P.filter(([n]) => !t || n.toLowerCase().includes(t)).map(([nome, caminho]) => ({ nome, caminho }));
  const doServidor = r ? [
    ["Projetos", (r.projetos || []).map(p => ({ nome: p.titulo || p.nome, caminho: inicioDe(p), sub: p.formato === "9:16" ? "Short" : "Longo" }))],
    ["Mímico", (r.mimico || []).map(x => ({ nome: x.nome, caminho: "/mimico/" + U(x.id) }))],
    ["Estilos de motion", (r.motion || []).map(x => ({ nome: x.nome || x.id, caminho: "/bibliotecas/motion?e=" + U(x.id) }))],
    ["Vozes", (r.vozes || []).map(x => ({ nome: x.name, caminho: "/voz?v=" + U(x.id) }))],
  ] : [];
  const todos = [...gBlocos, ...acoes, ...gTelas, ...doServidor.flatMap(([, l]) => l)];
  const nada = !!t && !todos.length && (!!r || busca.length < 2);
  const procurando = busca.length >= 2 && !r && !erro;

  const tecla = ev => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const f = todos[0];
    if (!f) return;
    if (f.caminho) { aoFechar(); ir(f.caminho); } else setPergunta(f.tipo);
  };

  const confirmar = async () => {
    setOcupado(true);
    try {
      if (pergunta === "aprovar") {
        const res = await aprovarBloco(id, esp + 1);
        avisar(`Bloco ${esp + 1} aprovado${res.retomou ? "; a produção seguiu" : ""}.`);
      } else {
        const res = await ligarAutomatico(id);
        avisar(res.seguiu ? "100% automático: a produção seguiu sozinha." : "100% automático: vale a partir da próxima parada.");
      }
      aoFechar();
      if (fila && fila.recarregar) fila.recarregar();
    } catch (e) {
      avisar(e.message || String(e), "erro");
      setOcupado(false);
    }
  };

  const pe = (
    <>
      <span className="texto-p pq-dica">Enter abre o primeiro · Esc fecha</span>
      <button type="button" className="bt" onClick={aoFechar}>Fechar</button>
    </>
  );

  return (
    <Janela titulo="Procurar" aoFechar={aoFechar} pe={pe}>
      <div className="pq" data-fn="barra_procurar">
        <label className="pq-campo">
          <Search className="ico ico-p" aria-hidden="true" />
          <span className="cv-sr">Procurar</span>
          <input className="campo" value={q} onChange={ev => setQ(ev.target.value)} onKeyDown={tecla} autoComplete="off"
            placeholder="Procurar projetos, blocos, ações, estilos, vozes, telas…" aria-label="Procurar" />
        </label>
        <div className="pq-res" aria-live="polite">
          {procurando && <p className="texto-p" role="status">Procurando…</p>}
          {erro && (
            <div className="cv-alerta" role="alert">
              <p>Não deu para procurar: {erro}</p>
              <button type="button" className="bt bt-pequeno" onClick={() => setTentativa(n => n + 1)}>Tentar de novo</button>
            </div>
          )}
          {erroBlocos && <p className="texto-p" role="alert">Não deu para ler os blocos deste vídeo: {erroBlocos}</p>}
          <GrupoProcura titulo="Blocos" itens={gBlocos} aoAbrir={aoFechar} />
          {acoes.length > 0 && (
            <section className="pq-grupo" aria-label="Ações" data-fn="barra_procurar_acoes">
              <h3 className="pq-tit">Ações</h3>
              <ul>
                {acoes.map((a, i) => (
                  <motion.li key={a.nome} initial={calmo ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(i, 10) * 0.04 }}>
                    {a.caminho ? (
                      <a className="linha pq-item" href={hrefDe(a.caminho)} onClick={aoFechar}>
                        <span className="linha-texto"><span className="linha-titulo">{a.nome}</span></span>
                        <span className="texto-p">{a.sub}</span>
                      </a>
                    ) : (
                      <button type="button" className="linha pq-item" aria-expanded={pergunta === a.tipo} disabled={ocupado}
                        onClick={() => setPergunta(a.tipo)}>
                        <span className="linha-texto"><span className="linha-titulo">{a.nome}</span></span>
                        <span className="texto-p">{a.sub}</span>
                      </button>
                    )}
                    <AnimatePresence initial={false}>
                      {pergunta === a.tipo && (
                        <motion.div key="pergunta" className="cv-confirma pq-confirma" role="group" aria-label="Confirmar"
                          initial={calmo ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                          exit={calmo ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.22 }}>
                          <p>{a.pergunta}</p>
                          <div className="fila">
                            <button type="button" className="bt bt-pequeno bt-principal" disabled={ocupado} onClick={confirmar}>
                              {ocupado ? "Um momento…" : a.sim}
                            </button>
                            <button type="button" className="bt bt-pequeno bt-fantasma" disabled={ocupado} onClick={() => setPergunta("")}>Não</button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.li>
                ))}
              </ul>
            </section>
          )}
          <GrupoProcura titulo="Telas" itens={gTelas} aoAbrir={aoFechar} />
          {doServidor.map(([tit, itens]) => <GrupoProcura key={tit} titulo={tit} itens={itens} aoAbrir={aoFechar} />)}
          {nada && <p className="texto-p">Nada encontrado.</p>}
        </div>
      </div>
    </Janela>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Hourglass, Image as Imagem, ListChecks, RotateCcw, ShieldAlert, Sparkles } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { DoisToques, useEntrada } from "./comuns.jsx";
import { VerLog } from "./FilaPlaca.jsx";
import { etapaNome, lerAbertas, lerIaGuia, plural, retomar, tituloDe } from "./dados.js";

// o filtro fica guardado enquanto o MOTOR MORPH está aberto, como na tela atual
const PF = { tipo: "tudo", todos: false };
const FILTROS = [["tudo", "Tudo"], ["parou", "Paradas"], ["pendente", "Pendentes"], ["aberta", "Abertas"]];

export default function Pendencias({ projetos, esperando, versao, depois, falhou }) {
  const [tipo, setTipo] = useState(PF.tipo);
  const [todos, setTodos] = useState(PF.todos);
  const [abertas, setAbertas] = useState({ itens: [], guia: null, lendo: false });
  const entrada = useEntrada();
  const lista = projetos || [];
  const ps = todos ? lista : lista.slice(0, 15);
  const quer = t => tipo === "tudo" || tipo === t;
  const querAberta = quer("aberta");
  const nomes = ps.map(p => p.nome).join("\n");

  useEffect(() => {
    if (!querAberta) return undefined;
    let vivo = true;
    setAbertas(a => ({ ...a, lendo: true }));
    const alvo = nomes ? nomes.split("\n").map(nome => ({ nome })) : [];
    Promise.all([lerAbertas(alvo), lerIaGuia().catch(() => null)])
      .then(([itens, guia]) => { if (vivo) setAbertas({ itens, guia, lendo: false }); });
    return () => { vivo = false; };
  }, [querAberta, nomes, versao]);

  const retomarBt = (p, rotulo) => (
    <DoisToques rotulo={rotulo} sim="Sim, retomar (usa a placa e a IA)" titulo="Retomar a produção de onde parou? Usa a placa de vídeo e a IA."
      icone={<RotateCcw className="ico ico-p" />}
      aoConfirmar={async () => { try { await retomar(p.nome); depois("Produção retomada."); } catch (e) { falhou(e); } }} />
  );
  const ver = nome => <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(nome))}>Ver</a>;

  const itens = [];
  if (esperando > 0) itens.push({ k: "nav", ico: <Imagem className="ico" />, titulo: `${plural(esperando, "imagem", "imagens")} esperando o seu aceite`,
    meta: ["Feitas no navegador"], fim: <a className="bt bt-pequeno" href={hrefDe("/navegador")}>Ver as imagens</a> });
  if (quer("parou")) lista.filter(p => p.estado === "falhou").forEach(p => itens.push({ k: "f:" + p.nome, tom: " coral", selo: "parou",
    ico: <ShieldAlert className="ico" />, titulo: `${p.titulo} parou em ${etapaNome(p.falhou_em)}`, meta: [p.erro || "sem detalhe do erro"],
    fim: <>{ver(p.nome)}<VerLog id={p.nome} />{retomarBt(p, "Retomar")}</> }));
  if (quer("pendente")) lista.filter(p => p.pendente_em && p.estado !== "falhou").forEach(p => itens.push({ k: "e:" + p.nome, tom: " ambar", selo: "pendente",
    ico: <Hourglass className="ico" />, titulo: `${p.titulo}: ${p.pendente_titulo || etapaNome(p.pendente_em) + " não saiu"}`, meta: [p.pendente_erro || "sem detalhe do erro"],
    fim: <><VerLog id={p.nome} />{p.estado === "rodando" ? null : retomarBt(p, "Tentar de novo")}</> }));
  if (querAberta) {
    abertas.itens.forEach(({ nome, pend }) => itens.push({ k: "a:" + nome, selo: "aberta", ico: <ListChecks className="ico" />,
      titulo: `${tituloDe(lista, nome)}: ${plural(pend.length, "pendência", "pendências")}`,
      meta: pend.slice(-3).map(a => `${a.quando || ""} · ${a.mensagem}`), fim: ver(nome) }));
    const g = abertas.guia;
    if (g && g.tarefas && g.tarefas.length) itens.push({ k: "guia", selo: "aberta", ico: <Sparkles className="ico" />,
      titulo: `${g.tarefas.length} tarefa(s) esperando a IA guia`, meta: [g.tarefas.map(t => t.etapa).join(", ")],
      fim: <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/conexoes/cerebros")}>Ver</a> });
  }

  return (
    <section className="cartao" aria-label="Esperando você" id="pendencias" data-fn="fi_pendencias">
      <div className="cartao-cab fl-quebra">
        <div className="fl-cab-titulo">
          <h2 className="titulo-secao">Esperando você</h2>
          <span className={"fl-conta" + (itens.length ? " ambar" : "")}>{itens.length}</span>
          <span className="rotulo">Pendências</span>
        </div>
        <span className="texto-p reticencias">O que deu errado ou espera você, de todos os projetos</span>
      </div>
      {projetos ? (
        <div className="fl-filtros">
          <div className="chips" role="group" aria-label="Filtrar as pendências">
            {FILTROS.map(([k, n]) => (
              <button key={k} type="button" className={"chip" + (tipo === k ? " ativo" : "")} aria-pressed={tipo === k}
                onClick={() => { PF.tipo = k; setTipo(k); }}>
                {tipo === k && <motion.span layoutId="fl-chip-pilula" className="pilula" transition={{ duration: 0.25 }} />}
                <span className="seg-texto">{n}</span>
              </button>
            ))}
          </div>
          <label className="fl-marcar">
            <input type="checkbox" checked={todos} onChange={ev => { PF.todos = ev.target.checked; setTodos(ev.target.checked); }} />
            <span>Todos os projetos ({lista.length})</span>
          </label>
        </div>
      ) : (
        <p className="texto-p" role="status">A lista de projetos ainda não disponível nesta tela.</p>
      )}
      {querAberta && abertas.lendo && <p className="texto-p" role="status">Conferindo os projetos…</p>}
      <ul className="linhas" aria-live="polite">
        {itens.map((it, i) => (
          <motion.li key={it.k} className="linha" {...entrada(i)}>
            <span className={"fl-pend-ico" + (it.tom || "")}>{it.ico}</span>
            <div className="linha-texto">
              <p className="linha-titulo" title={it.titulo}>{it.titulo}</p>
              {it.meta.map((m, j) => <p key={j} className="linha-meta" title={m}>{m}</p>)}
            </div>
            <div className="linha-fim">
              {it.selo && <span className={it.selo === "parou" ? "selo selo-atraso" : "selo"}>{it.selo}</span>}
              {it.fim}
            </div>
          </motion.li>
        ))}
      </ul>
      {!itens.length && !(querAberta && abertas.lendo) && (
        <p className="texto-p">Nenhuma pendência {tipo === "tudo" ? "aberta" : "neste filtro"}. O que der errado aparece aqui.</p>
      )}
    </section>
  );
}

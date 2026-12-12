// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, Copy, Cpu, Eye, ScrollText, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { Breve, DoisToques, Erro, useEntrada } from "./comuns.jsx";
import { TIPO, cancelarMimico, cancelarProducao, cancelarTarefa, copiar, ehShort, etapaNome, lerLog, pct, pct100, seg, tituloDe } from "./dados.js";

const Cancelar = ({ pergunta, aoConfirmar }) => (
  <DoisToques rotulo="Cancelar" sim="Sim, cancelar" titulo={pergunta} className="bt bt-pequeno fl-bt-cancelar"
    icone={<X className="ico ico-p" />} aoConfirmar={aoConfirmar} />
);

// o servidor já devolve o texto sem chaves: aqui só mostra e copia
function JanelaLog({ id, aoFechar }) {
  const avisar = useAvisar();
  const [r, setR] = useState(null);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    setErro("");
    lerLog(id).then(d => { if (vivo) setR(d); }, e => { if (vivo) setErro(e.message || String(e)); });
    return () => { vivo = false; };
  }, [id, vez]);
  const copiarTudo = async () => {
    try { await copiar(r.texto); avisar("Registro copiado."); } catch (e) { avisar(e.message || String(e), "erro"); }
  };
  return (
    <Janela titulo={r ? `Registro de “${r.titulo}”` : "Registro do projeto"} aoFechar={aoFechar}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>
        <button type="button" className="bt bt-principal" onClick={copiarTudo} disabled={!r}><Copy className="ico ico-p" />Copiar</button>
      </>}>
      {erro ? <Erro texto="Não deu para ler o registro" msg={erro} aoTentar={() => setVez(v => v + 1)} />
        : !r ? <p className="texto-p" role="status">Lendo o registro…</p>
        : (
          <>
            <ul className="fl-log-resumo">{(r.resumo || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
            <pre className="fl-log" tabIndex={0} role="region" aria-label="Registro completo: etapa, motivo, avisos e fim do registro">{r.texto}</pre>
          </>
        )}
    </Janela>
  );
}

export function VerLog({ id }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setAberto(true)} aria-haspopup="dialog"
        title="Mostra o que deu errado e o fim do registro, para ler e copiar" data-fn="ver_log">
        <ScrollText className="ico ico-p" />Ver log
      </button>
      <AnimatePresence>{aberto && <JanelaLog key="log" id={id} aoFechar={() => setAberto(false)} />}</AnimatePresence>
    </>
  );
}

const Barra = ({ p }) => <span className="progresso"><span style={{ "--p": p + "%" }} /></span>;

export function PlacaCartao({ g }) {
  const agora = g.ocupada ? `${g.tarefa || "tarefa pesada"}${g.quem ? " · " + g.quem : ""}` : "";
  return (
    <section className="cartao" aria-label="Placa de vídeo">
      <div className="cartao-cab fl-quebra">
        <div className="fl-placa-id">
          <span className="fl-placa-ico"><Cpu className="ico" /></span>
          <div className="fl-min">
            <p className="fl-placa-nome" role="status">Placa de vídeo · <span className={g.ocupada ? "fl-ocupada" : "fl-livre"}>{g.ocupada ? "ocupada" : "livre"}</span></p>
            <p className="texto-p reticencias">{g.ocupada ? `${agora} · há ${seg(g.desde_s)}` : "Nenhuma tarefa usando a placa agora."}</p>
          </div>
        </div>
        <button type="button" className="bt" disabled aria-disabled="true" title="Liberar a memória da placa por aqui ainda não existe">
          <ArrowDownToLine className="ico" /><span>Liberar a placa (descarregar a voz)</span><Breve />
        </button>
      </div>
      <div className="fl-grade">
        <div className={"fl-bloco" + (g.ocupada ? " atual" : "")}>
          <span className="rotulo">Tarefa atual</span>
          <span className="fl-bloco-titulo">{g.ocupada ? agora : "Nenhuma"}</span>
          <span className="texto-p">{g.ocupada ? `Na placa há ${seg(g.desde_s)}` : "A placa está livre."}</span>
        </div>
        <div className="fl-bloco">
          <span className="rotulo">Memória da placa</span>
          <span className="fl-bloco-titulo">Ainda não disponível</span>
          <span className="texto-p">O MOTOR MORPH ainda não mede o uso da memória da placa aqui.</span>
        </div>
        <div className="fl-bloco">
          <span className="rotulo">Próxima na placa</span>
          <span className="fl-bloco-titulo">Ainda não disponível</span>
          <span className="texto-p">A ordem e o tempo estimado ainda não vêm do servidor; a fila abaixo mostra o que está rodando.</span>
        </div>
      </div>
    </section>
  );
}

export function FilaPlaca({ f, g, projetos, depois, falhou }) {
  const entrada = useEntrada();
  const fazer = (fn, ok, ja) => async () => {
    try { const r = await fn(); depois(ja && !(r && r.ok) ? ja : ok); } catch (e) { falhou(e); }
  };
  const itens = [
    ...(g.ocupada ? [{ k: "gpu" }] : []),
    ...(projetos || []).filter(p => p.estado === "rodando").map(p => ({ k: "p:" + p.nome, p })),
    ...(f.tarefas || []).map(t => ({ k: `t:${t.projeto}:${t.tipo}`, t })),
  ];
  const celulas = it => {
    if (it.k === "gpu") return (
      <>
        <td><span className="fl-celula"><Cpu className="ico ico-p" /><span className="reticencias">Na placa agora: {g.tarefa || "tarefa pesada"}</span></span></td>
        <td title={g.quem || ""}>{g.quem || "—"}</td>
        <td>usando a placa</td>
        <td>há {seg(g.desde_s)}</td>
        <td />
      </>
    );
    if (it.p) {
      const p = it.p, v = pct(p.progresso);
      return (
        <>
          <td><span className="fl-celula"><span className="selo">{ehShort(p) ? "Short" : "Longo"}</span><span className="reticencias">{etapaNome(p.etapa_atual) || "produzindo"}</span></span></td>
          <td title={p.titulo}>{p.titulo}</td>
          <td><span className="fl-etapa"><span>{v}% feito</span><Barra p={v} /></span></td>
          <td title="Estimativa ainda não disponível">—</td>
          <td><div className="fl-acoes-fila">
            <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(p.nome))}>Abrir</a>
            <VerLog id={p.nome} />
            <Cancelar pergunta="Cancelar esta produção agora? A etapa em andamento para e pode ser retomada depois."
              aoConfirmar={fazer(() => cancelarProducao(p.nome), "Produção cancelada.", "Ela já tinha parado.")} />
          </div></td>
        </>
      );
    }
    const t = it.t, v = pct100(t.progresso);
    return (
      <>
        <td><span className="fl-celula"><span className="reticencias">{TIPO[t.tipo] || t.tipo}</span></span></td>
        <td title={tituloDe(projetos, t.projeto)}>{tituloDe(projetos, t.projeto)}</td>
        <td><span className="fl-etapa"><span title={t.mensagem || ""}>{t.mensagem || `${v}%`}</span><Barra p={v} /></span></td>
        <td title="Estimativa ainda não disponível">{v}%</td>
        <td><div className="fl-acoes-fila">
          <VerLog id={t.projeto} />
          <Cancelar pergunta="Cancelar esta tarefa?" aoConfirmar={fazer(() => cancelarTarefa(t.projeto, t.tipo), "Tarefa cancelada.", "Ela já tinha terminado.")} />
        </div></td>
      </>
    );
  };
  return (
    <section className="cartao" aria-label="Fila da placa de vídeo" data-fn="fi_fila_placa">
      <div className="cartao-cab fl-quebra">
        <div className="fl-cab-titulo">
          <h2 className="titulo-secao">Fila da placa de vídeo</h2>
          <span className="fl-conta" aria-live="polite">{itens.length}</span>
        </div>
        <span className="texto-p reticencias">{projetos ? "Uma tarefa pesada por vez" : "A lista de produções ainda não disponível aqui"}</span>
      </div>
      {itens.length ? (
        <table className="tabela fl-tabela">
          <colgroup><col className="fl-col-pos" /><col /><col /><col className="fl-col-etapa" /><col className="fl-col-tempo" /><col className="fl-col-acao" /></colgroup>
          <thead><tr><th>#</th><th>Tarefa</th><th>Projeto</th><th>Etapa</th><th>Tempo</th><th>Ação</th></tr></thead>
          <tbody>
            {itens.map((it, i) => (
              <motion.tr key={it.k} className={i === 0 ? "fl-proxima" : undefined} {...entrada(i)}>
                <td><span className="fl-pos">{i + 1}</span></td>
                {celulas(it)}
              </motion.tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="vazio" role="status">
          <span className="vazio-ico"><Cpu className="ico" /></span>
          <h3>Nada na fila agora.</h3>
          <p>A placa está livre. Quando um vídeo precisar da placa, ele aparece aqui.</p>
        </div>
      )}
    </section>
  );
}

export function Mimico({ lista, depois, falhou }) {
  const entrada = useEntrada();
  if (!lista.length) return null;
  const parar = id => async () => { try { await cancelarMimico(id); depois("Criação do Mímico parada."); } catch (e) { falhou(e); } };
  return (
    <section className="cartao" aria-label="Estudos do Mímico" data-fn="fi_fila_placa">
      <div className="cartao-cab">
        <div className="fl-cab-titulo">
          <h2 className="titulo-secao">Estudos do Mímico</h2>
          <span className="fl-conta">{lista.length}</span>
          <span className="selo">função paga</span>
        </div>
      </div>
      <ul className="linhas">
        {lista.map((m, i) => (
          <motion.li key={m.id} className="linha" {...entrada(i)}>
            <span className="fl-pend-ico"><Eye className="ico" /></span>
            <div className="linha-texto">
              <p className="linha-titulo">{m.nome}</p>
              <p className="linha-meta">{m.msg || m.etapa || ""}</p>
            </div>
            <div className="linha-fim">
              <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/mimico/" + U(m.id))}>Abrir</a>
              <Cancelar pergunta="Parar esta criação do Mímico?" aoConfirmar={parar(m.id)} />
            </div>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

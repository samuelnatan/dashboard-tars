// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Plus } from "lucide-react";
import { useProjeto, U } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Projeto from "../../casco/Projeto.jsx";
import { CASCATA, ITEM, refsCheias, roteiroLiberado } from "./comum.js";
import { avisoAlvo, blocosDe, erroTamanho, escreverRoteiro, juntar, salvarRoteiro } from "./dadosRoteiro.js";
import RoteiroSem from "./RoteiroSem.jsx";
import RoteiroAcoes from "./RoteiroAcoes.jsx";
import RoteiroCab from "./RoteiroCab.jsx";
import RoteiroBloco from "./RoteiroBloco.jsx";
import RoteiroInstrucoes from "./RoteiroInstrucoes.jsx";
import RoteiroVoz from "./RoteiroVoz.jsx";
import RoteiroTexto from "./RoteiroTexto.jsx";
import RoteiroComparar from "./RoteiroComparar.jsx";
import RoteiroLado from "./RoteiroLado.jsx";
import RoteiroSkills from "./RoteiroSkills.jsx";
import { JanelaNerd } from "./RoteiroNerd.jsx";
import "../../estilo/projeto-roteiro.css";

const VISIVEIS = 8;

export default function Roteiro({ params, fila, config, ir }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const texto = (p && p.roteiro && p.roteiro.texto) || "";
  const salvos = useMemo(() => blocosDe(texto), [texto]);
  const [blocos, setBlocos] = useState([]);
  const [hist, setHist] = useState([]);
  const [todos, setTodos] = useState(false);
  const [janela, setJanela] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [instrAberta, setInstrAberta] = useState(false);
  const foto = useRef(null);
  const btEscrever = useRef(null);

  // texto novo no servidor (escrito, salvo ou reescrito): a edição recomeça dele
  useEffect(() => { setBlocos(salvos); setHist([]); }, [salvos]);

  if (!p) {
    return erro ? (
      <div className="vazio rt-carregar" role="alert">
        <h3>Não consegui abrir o projeto</h3>
        <p>{erro}</p>
        <button type="button" className="bt" onClick={recarregar}>Tentar de novo</button>
      </div>
    ) : <p className="texto-p rt-carregar" role="status">Carregando o projeto…</p>;
  }

  const e = p.entrada || {};
  const rt = texto ? p.roteiro : null;
  const rodando = p.estado === "rodando";
  const aprov = roteiroLiberado(p);
  const editado = juntar(blocos) !== juntar(salvos);
  const textoAtual = editado ? juntar(blocos) : texto;
  const refs = refsCheias(e);
  const visiveis = todos ? blocos : blocos.slice(0, VISIVEIS);
  const travado = rodando || !!ocupado;

  const mexer = novo => { setHist(h => [...h.slice(-49), blocos]); setBlocos(novo); };
  const mudar = (i, v) => setBlocos(b => b.map((x, j) => (j === i ? v : x)));
  const aoFoco = () => { foto.current = blocos; };
  const aoSair = () => {
    const antes = foto.current;
    foto.current = null;
    if (antes && juntar(antes) !== juntar(blocos)) setHist(h => [...h.slice(-49), antes]);
  };
  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= blocos.length) return;
    const n = [...blocos];
    [n[i], n[j]] = [n[j], n[i]];
    mexer(n);
  };
  const focarBloco = i => setTimeout(() => { const el = document.getElementById("rt-bloco-" + i); if (el) { el.focus(); el.scrollIntoView({ block: "center", behavior: reduzir ? "auto" : "smooth" }); } }, 80);
  const adicionar = () => { mexer([...blocos, ""]); setTodos(true); focarBloco(blocos.length); };
  const desfazer = () => { if (!hist.length) return; setBlocos(hist[hist.length - 1]); setHist(hist.slice(0, -1)); };
  const irAoBloco = i => { if (i >= VISIVEIS) setTodos(true); focarBloco(i); };
  const irEscrever = () => {
    setInstrAberta(true);
    setTimeout(() => { const b = btEscrever.current; if (b) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); } }, 300);
  };

  async function escrever(refazer) {
    setOcupado(refazer ? "refazer" : "escrever");
    try {
      await escreverRoteiro(id, refazer, p.automatico);
      avisar("A Motor MORPH começou a escrever.");
      if (fila && fila.recarregar) fila.recarregar();
      await recarregar();
    } catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  }

  async function gravar(txt, irVoz = false) {
    const er = erroTamanho(txt);
    if (er) { avisar(er, "erro"); return false; }
    setOcupado(irVoz ? "narrar" : "salvar");
    try {
      await salvarRoteiro(id, txt);
      avisar(txt === texto ? "Roteiro aprovado." : "Roteiro salvo e aprovado.");
      await recarregar();
      if (irVoz) ir(`/p/${U(id)}/voz`);
      return true;
    } catch (x) { avisar(x.message, "erro"); return false; }
    finally { setOcupado(""); }
  }

  return (
    <Projeto p={p} id={id} etapa="roteiro" recarregar={recarregar}>
      <div className="rt">
        <div className="topo-tela">
          <div>
            <h2 className="titulo-secao rt-titulo">Roteiro e voz</h2>
            <p className="subtitulo">Roteiro e voz do vídeo numa tela só. Revise, edite à mão e escolha quem narra.</p>
          </div>
          {rt && (
            <RoteiroAcoes temRefs={refs.length > 0} editado={editado} podeDesfazer={hist.length > 0} desligado={travado}
              aoComparar={() => setJanela("comparar")} aoDesfazer={desfazer} aoAbrir={setJanela} aoEscreverDeNovo={irEscrever} />
          )}
        </div>

        {!rt ? (
          <RoteiroSem p={p} id={id} ocupado={ocupado} aoEscrever={() => escrever(false)} aoColar={() => setJanela("colar")}
            aoMudou={recarregar} aoLerNerd={() => setJanela("nerd")} />
        ) : (
          <div className="rt-caixa">
            <div className="roteiro-grade">
              <section className="pilha coluna-roteiro" aria-label="Roteiro">
                <RoteiroCab p={p} id={id} blocos={blocos} editado={editado} aprov={aprov} temRefs={refs.length > 0}
                  aoLado={() => setJanela("lado")} irAoBloco={irAoBloco} />
                <RoteiroInstrucoes p={p} id={id} aberta={instrAberta} aoAlternar={() => setInstrAberta(v => !v)} refBotao={btEscrever}
                  desligado={travado} ocupado={ocupado === "refazer"} aoEscrever={() => escrever(true)}
                  aoMudou={recarregar} aoLerNerd={() => setJanela("nerd")} />
                <motion.div className="blocos" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
                  {visiveis.map((b, i) => (
                    <motion.div key={i} variants={ITEM}>
                      <RoteiroBloco i={i} valor={b} salvo={salvos[i]} ultimo={i === blocos.length - 1} desligado={rodando}
                        aoMudar={v => mudar(i, v)} aoFoco={aoFoco} aoSair={aoSair} aoMover={d => mover(i, d)}
                        aoApagar={() => mexer(blocos.filter((_, j) => j !== i))} />
                    </motion.div>
                  ))}
                </motion.div>
                {blocos.length > visiveis.length && (
                  <button type="button" className="bt bt-fantasma" onClick={() => setTodos(true)}>
                    Mostrar os outros {blocos.length - visiveis.length} blocos e o fechamento
                  </button>
                )}
                <button type="button" className="novo-bloco" onClick={adicionar} disabled={rodando}><Plus className="ico ico-p" />Adicionar bloco</button>
                {(p.roteiro.fontes || []).length > 0 && (
                  <details className="cartao compacto rt-fontes">
                    <summary>Fontes ({p.roteiro.fontes.length})</summary>
                    <ul>{p.roteiro.fontes.map((f, i) => <li key={i}>{f.afirmacao} · <span className="rt-quebra">{f.fonte}</span></li>)}</ul>
                  </details>
                )}
              </section>

              <RoteiroVoz p={p} id={id} config={config} aprov={aprov} editado={editado} rodando={rodando} ocupado={ocupado}
                aviso={editado ? avisoAlvo(textoAtual, e.chars_alvo) : ""} aoAprovar={irVoz => gravar(textoAtual, irVoz)} />
            </div>
          </div>
        )}

        <AnimatePresence>
          {janela === "colar" && (
            <RoteiroTexto key="colar" titulo="Já tenho o texto" inicial="" alvo={e.chars_alvo} p={p} ocupado={ocupado === "salvar"}
              aoFechar={() => setJanela("")} aoSalvar={gravar} />
          )}
          {janela === "editar" && (
            <RoteiroTexto key="editar" titulo="Editar o roteiro" inicial={textoAtual} alvo={e.chars_alvo} p={p} ocupado={ocupado === "salvar"}
              aoFechar={() => setJanela("")} aoSalvar={gravar} />
          )}
          {janela === "comparar" && (
            <RoteiroComparar key="comparar" salvos={salvos} blocos={blocos} aoFechar={() => setJanela("")}
              aoVoltar={() => { mexer(salvos); setJanela(""); }} />
          )}
          {janela === "lado" && <RoteiroLado key="lado" refs={refs} blocos={blocos} aoFechar={() => setJanela("")} />}
          {(janela === "skills" || janela === "minhas") && (
            <RoteiroSkills key="skills" p={p} id={id} abaInicial={janela} aoFechar={() => setJanela("")} aoSalvo={recarregar} />
          )}
          {janela === "nerd" && <JanelaNerd key="nerd" id={id} aoFechar={() => setJanela("")} />}
        </AnimatePresence>
      </div>
    </Projeto>
  );
}

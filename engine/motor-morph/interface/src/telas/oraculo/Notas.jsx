// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { FileSearch, Folder, FolderPlus, Plus, Search, StickyNote, Zap } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import AnexoVer from "./AnexoVer.jsx";
import Descartar from "./Descartar.jsx";
import ImportarNotas from "./ImportarNotas.jsx";
import NotaEditor from "./NotaEditor.jsx";
import NotasArvore from "./NotasArvore.jsx";
import NovaPasta from "./NovaPasta.jsx";
import useNota from "./useNota.js";
import { lerAnexos } from "./dados.js";
import { entrada } from "./comum.js";
import { ancestors, parentPath } from "./nucleo.js";
import { erroDe } from "./acoes.js";

// as notas do canal: pastas à esquerda; a nota aberta estica por cima do meio e os logins (children) descem
export default function Notas({ canal, gravar, ultimo, recarregar, registrar, children }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const arvore = useRef(null);
  const [anexos, setAnexos] = useState([]);
  const [erroAnexos, setErroAnexos] = useState("");
  const [lendo, setLendo] = useState(false);
  const [busca, setBusca] = useState("");
  const [abertas, setAbertas] = useState(() => new Set(["Planejamento", "Casos de estudo"]));
  const [janela, setJanela] = useState(null);

  const abrirPastas = useCallback(lista => setAbertas(s => new Set([...s, ...lista])), []);
  const nota = useNota({ ultimo, gravar, anexos, recarregar, avisar, abrirPastas });
  const { descarregar } = nota;
  useEffect(() => { registrar(descarregar); return () => registrar(null); }, [registrar, descarregar]);

  const lerLista = useCallback(async () => {
    setLendo(true);
    try { setAnexos(await lerAnexos(canal.id)); setErroAnexos(""); }
    catch (e) { setErroAnexos(erroDe(e)); }
    finally { setLendo(false); }
  }, [canal.id]);
  useEffect(() => { lerLista(); }, [lerLista]);

  const entradas = useMemo(() => [...canal.notes, ...anexos], [canal.notes, anexos]);

  const alternar = caminho => {
    if (busca.trim()) { setBusca(""); abrirPastas([caminho]); return; }
    setAbertas(s => {
      const n = new Set(s);
      if (n.has(caminho)) n.delete(caminho); else n.add(caminho);
      return n;
    });
  };

  const apagarPasta = async caminho => {
    const dentro = p => p === caminho || p.startsWith(caminho + "/");
    const c = ultimo();
    if ([...c.notes, ...anexos].some(e => dentro(parentPath(e.path)))) {
      avisar("A pasta tem arquivos. Apague ou mova os arquivos antes.", "erro");
      return;
    }
    try {
      await gravar(atual => ({ ...atual, folders: atual.folders.filter(p => !dentro(p)) }));
      avisar("Pasta apagada.");
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
    }
  };

  const concluir = async () => {
    const id = await nota.concluir();
    if (id === null) return;
    requestAnimationFrame(() => {
      const raiz = arvore.current;
      if (!raiz) return;
      const alvo = (id && raiz.querySelector(`[data-nota="${CSS.escape(id)}"]`)) || raiz.querySelector("input[type=search]");
      if (alvo) alvo.focus();
    });
  };

  const terminouImportar = useCallback(pasta => { lerLista(); if (pasta) abrirPastas([pasta]); }, [lerLista, abrirPastas]);
  const verAnexo = a => setJanela({ tipo: "anexo", anexo: a });
  const d = nota.rascunho;

  return (
    <div className={"on-grade" + (d ? " on-esticada" : "")}>
      <motion.section ref={arvore} className="cartao compacto on-arvore" aria-label="Pastas e notas" {...entrada(reduzir, 0, true)}>
        <label className="on-busca">
          <Search className="ico ico-p" aria-hidden="true" />
          <input type="search" className="campo" value={busca} placeholder="Buscar notas e anexos…" aria-label="Buscar notas e anexos"
            onChange={ev => setBusca(ev.target.value)} />
        </label>
        <div className="on-acoes">
          <button type="button" className="bt bt-pequeno" data-fn="oraculo_notas" onClick={() => nota.abrir("")}>
            <Plus className="ico ico-p" aria-hidden="true" />Nova nota
          </button>
          <button type="button" className="bt bt-pequeno" data-fn="oraculo_notas" onClick={() => setJanela({ tipo: "pasta" })}>
            <FolderPlus className="ico ico-p" aria-hidden="true" />Nova pasta
          </button>
          <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_caso_estudo" title="Nota nova já com o modelo de caso de estudo"
            onClick={() => nota.abrir("", "case")}>
            <FileSearch className="ico ico-p" aria-hidden="true" />Caso de estudo
          </button>
          <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_anotacao_rapida" title="Nota curta, na pasta Anotações rápidas"
            onClick={() => nota.abrir("", "quick")}>
            <Zap className="ico ico-p" aria-hidden="true" />Anotação rápida
          </button>
        </div>
        {erroAnexos && (
          <div className="oc-erro" role="alert">
            <p>Não consegui ler os anexos: {erroAnexos}</p>
            <button type="button" className="bt bt-pequeno" onClick={lerLista} disabled={lendo}>{lendo ? "Tentando…" : "Tentar de novo"}</button>
          </div>
        )}
        <div className="on-arvore-caixa">
          <NotasArvore canal={canal} anexos={anexos} busca={busca} abertas={abertas} aberta={d ? d.id : ""} aoAlternar={alternar}
            aoAbrirNota={id => nota.abrir(id)} aoAbrirAnexo={verAnexo} aoApagarPasta={apagarPasta} />
        </div>
        <ImportarNotas ultimo={ultimo} anexos={anexos} gravar={gravar} recarregar={recarregar} aoTerminar={terminouImportar} />
        <p className="on-arvore-pe"><Folder className="ico ico-p" aria-hidden="true" /><span>Guardado na pasta do MOTOR MORPH, neste computador</span></p>
      </motion.section>

      {d ? (
        <NotaEditor key={d.serial} nota={nota} canal={canal} entradas={entradas} anexos={anexos} aoConcluir={concluir}
          aoAbrirNota={(id, secao) => nota.abrir(id, "note", true, secao)} aoAbrirAnexo={verAnexo} />
      ) : (
        <motion.section className="cartao on-editor on-sem-nota" aria-label="Nota aberta" {...entrada(reduzir, 1, true)}>
          <div className="vazio on-vazio-nota">
            <span className="vazio-ico" aria-hidden="true"><StickyNote className="ico" /></span>
            <h3>{canal.notes.length ? "Nenhuma nota aberta" : "Este canal ainda não tem notas"}</h3>
            <p>{canal.notes.length
              ? "Clique numa nota à esquerda para abrir. Ela estica por cima do meio, com as pastas à esquerda e o texto à direita."
              : "Comece uma nota, um caso de estudo ou uma anotação rápida. Também dá para adicionar prints ou importar um vault."}</p>
            <button type="button" className="bt bt-principal bt-pequeno" data-fn="oraculo_notas" onClick={() => nota.abrir("")}>
              <Plus className="ico ico-p" aria-hidden="true" />Nova nota
            </button>
          </div>
        </motion.section>
      )}

      {children}

      {janela && janela.tipo === "pasta" && (
        <NovaPasta canal={canal} anexos={anexos} gravar={gravar} recarregar={recarregar}
          aoCriada={p => abrirPastas(ancestors(p))} aoFechar={() => setJanela(null)} />
      )}
      {janela && janela.tipo === "anexo" && <AnexoVer anexo={janela.anexo} aoFechar={() => setJanela(null)} />}
      {nota.pergunta && <Descartar erro={nota.pergunta.erro} aoResponder={nota.pergunta.responder} />}
    </div>
  );
}

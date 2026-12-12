// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Bold, Check, ChevronDown, Download, Folder, Heading2, Italic, Link2, List, ListChecks, SlidersHorizontal, Trash2 } from "lucide-react";
import NotaLer from "./NotaLer.jsx";
import SegundoToque from "./SegundoToque.jsx";
import { altura, mola } from "./comum.js";
import { formatSelection, nameIsValid, NOTE_TYPES, notePath, noteSaveStatus } from "./nucleo.js";
import { baixar } from "./utilNotas.js";

const FORMATOS = [["bold", "Negrito", Bold], ["italic", "Itálico", Italic], ["heading", "Título", Heading2],
  ["list", "Lista", List], ["task", "Tarefa", ListChecks], ["link", "Link de nota", Link2]];
const MODOS = [["edit", "Editar"], ["read", "Ler"]];

// a nota aberta, esticada por cima do meio: Editar (Markdown com a barra de formatação) e Ler (pronto)
export default function NotaEditor({ nota, canal, entradas, anexos, aoConcluir, aoAbrirNota, aoAbrirAnexo }) {
  const reduzir = useReducedMotionConfig();
  const d = nota.rascunho;
  const idProps = useId();
  const titulo = useRef(null);
  const texto = useRef(null);
  const ler = useRef(null);
  const [props, setProps] = useState(false);
  const [concluindo, setConcluindo] = useState(false);
  const { salvar } = nota;

  useEffect(() => {
    // como openNote do antigo: nota nova começa no título, a que já existe no texto, a aberta por link na leitura
    const alvo = d.mode === "read" ? ler.current : d.id ? texto.current : titulo.current;
    if (!alvo || (d.mode === "read" && alvo.contains(document.activeElement))) return;
    alvo.focus({ preventScroll: true });
    if (!d.id && alvo.select) alvo.select();
  }, []);

  useEffect(() => {
    const tecla = ev => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== "s") return;
      ev.preventDefault();
      if (!document.querySelector(".cx-janela")) salvar(true);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [salvar]);

  const formatar = cmd => {
    const el = texto.current;
    if (!el) return;
    const f = formatSelection(cmd, el.value, el.selectionStart, el.selectionEnd);
    nota.mudar({ markdown: el.value.slice(0, f.from) + f.replacement + el.value.slice(f.to) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(f.selectionStart, f.selectionEnd); });
  };

  const trocarModo = m => {
    const el = texto.current;
    if (el) d.selecao = [el.selectionStart, el.selectionEnd, el.scrollTop];
    nota.modo(m);
    if (m === "edit") requestAnimationFrame(() => {
      const t = texto.current;
      if (!t) return;
      if (d.selecao) { t.setSelectionRange(d.selecao[0], d.selecao[1]); t.scrollTop = d.selecao[2]; }
      t.focus({ preventScroll: true });
    });
  };

  const concluir = async () => {
    setConcluindo(true);
    try { await aoConcluir(); } finally { setConcluindo(false); }
  };

  const baixarMd = () => {
    const t = d.title.trim();
    baixar(d.markdown, "text/markdown;charset=utf-8", (nameIsValid(t) ? t : "Nota") + ".md");
  };

  const pendente = d.version !== d.savedVersion;
  const ponto = d.error ? "ponto atraso" : d.saving || pendente || !d.id ? "ponto lilas" : "ponto";
  const pastas = !d.folder || canal.folders.includes(d.folder) ? canal.folders : [...canal.folders, d.folder];
  const estica = reduzir ? {} : d.esticou
    ? { initial: { clipPath: "inset(0 0 0 55%)", opacity: 0.6 }, animate: { clipPath: "inset(0 0 0 0%)", opacity: 1 }, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } }
    : { initial: { opacity: 0.8 }, animate: { opacity: 1 }, transition: { duration: 0.19 } };

  return (
    <motion.section className="cartao on-editor" aria-label={"Nota: " + (d.title || "sem título")} {...estica}>
      <div className="on-barra">
        <p className="on-trilha" title={d.folder || "Raiz do canal"}>
          <Folder className="ico ico-p" aria-hidden="true" /><span className="reticencias">{d.folder || "Raiz do canal"}</span>
        </p>
        <span className={"on-salvo" + (d.error ? " on-salvo-erro" : "")} role="status">
          <span className={ponto} aria-hidden="true" />{noteSaveStatus(d)}
        </span>
        <div className="segmentos seg-pilula on-modos" role="group" aria-label="Jeito de ver a nota">
          {MODOS.map(([m, t]) => (
            <button key={m} type="button" className={d.mode === m ? "ativo" : ""} aria-pressed={d.mode === m} onClick={() => trocarModo(m)}>
              {d.mode === m && <motion.span layoutId="on-modo-pilula" className="pilula" transition={mola(reduzir)} />}
              <span className="seg-texto">{t}</span>
            </button>
          ))}
        </div>
        <button type="button" className="bt bt-principal bt-pequeno" data-fn="oraculo_nota_esticada" onClick={concluir} disabled={concluindo}
          title="Salva e fecha a nota">
          <Check className="ico ico-p" aria-hidden="true" />{concluindo ? "Salvando…" : "Concluir"}
        </button>
      </div>

      {d.mode === "read" ? (
        <div className="on-ler" ref={ler} tabIndex={-1}>
          <h2 className="on-ler-nome">{d.title}</h2>
          <NotaLer markdown={d.markdown} caminho={d.path || notePath(d.folder, d.title)} entradas={entradas} anexos={anexos}
            notaId={d.id} secao={d.secao} aoAbrirNota={aoAbrirNota} aoAbrirAnexo={aoAbrirAnexo} />
        </div>
      ) : (
        <div className="on-folha">
          <input ref={titulo} className="on-titulo" aria-label="Título da nota" value={d.title} maxLength={160} placeholder="Título da nota"
            onChange={ev => nota.mudar({ title: ev.target.value })} />
          <button type="button" className="on-props-bt" aria-expanded={props} aria-controls={idProps} onClick={() => setProps(p => !p)}>
            <SlidersHorizontal className="ico ico-p" aria-hidden="true" />Propriedades
            <ChevronDown className={"ico ico-p on-seta" + (props ? " aberta" : "")} aria-hidden="true" />
          </button>
          <AnimatePresence initial={false}>
            {props && (
              <motion.div id={idProps} className="on-props-caixa" {...altura(reduzir)}>
                <div className="oc-campos-2 on-props">
                  <label className="oc-campo">
                    <span>Tipo</span>
                    <select className="campo" value={d.type} onChange={ev => nota.mudarTipo(ev.target.value)}>
                      {Object.entries(NOTE_TYPES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                  </label>
                  <label className="oc-campo">
                    <span>Pasta</span>
                    <select className="campo" value={d.folder} onChange={ev => nota.mudar({ folder: ev.target.value })}>
                      <option value="">Raiz do canal</option>
                      {pastas.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                </div>
                <p className="texto-p">Mudar o título renomeia a nota; mudar a pasta a move. Links de outras notas para ela podem precisar de ajuste.</p>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="on-formatar" role="toolbar" aria-label="Formatar o texto">
            {FORMATOS.map(([cmd, t, Ico]) => (
              <button key={cmd} type="button" className="on-bf" aria-label={t} title={t + (cmd === "bold" ? " (Ctrl+B)" : "")}
                onMouseDown={ev => ev.preventDefault()} onClick={() => formatar(cmd)}>
                <Ico className="ico ico-p" aria-hidden="true" />
              </button>
            ))}
          </div>
          <textarea ref={texto} className="campo on-texto" aria-label="Texto da nota em Markdown" spellCheck={false} placeholder="Escreva sua nota…"
            value={d.markdown} onChange={ev => nota.mudar({ markdown: ev.target.value })}
            onKeyDown={ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b") { ev.preventDefault(); formatar("bold"); } }} />
        </div>
      )}

      <footer className="on-pe">
        <span className="texto-p">Markdown · salva sozinho depois de uma pausa · Ctrl+S salva na hora</span>
        <div className="fila">
          {d.id && (
            <SegundoToque className="bt bt-fantasma bt-icone bt-pequeno oc-perigo" rotuloAria="Apagar nota"
              aviso={`Apagar a nota “${d.title}”? Isso não pode ser desfeito.`} aoConfirmar={nota.apagar} data-fn="oraculo_apagar_nota">
              <Trash2 className="ico ico-p" aria-hidden="true" />
            </SegundoToque>
          )}
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Baixar a nota em .md" title="Baixar a nota em .md" onClick={baixarMd}>
            <Download className="ico ico-p" />
          </button>
          <button type="button" className="bt bt-pequeno" onClick={() => salvar(true)} disabled={d.saving} title="Salvar nota (Ctrl+S)" aria-keyshortcuts="Control+S">
            Salvar
          </button>
        </div>
      </footer>
    </motion.section>
  );
}

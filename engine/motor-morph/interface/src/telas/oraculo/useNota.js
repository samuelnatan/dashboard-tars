// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { ancestors, CASE_TEMPLATE, nameIsValid, noteFolders, notePath, startNote } from "./nucleo.js";
import { erroDe } from "./acoes.js";
import { caminhoLivre, trocar } from "./utilNotas.js";

let serie = 0;

// a nota aberta, como state.note do antigo: rascunho com versão, salva sozinha depois de uma pausa e salva antes de sair
export default function useNota({ ultimo, gravar, anexos, recarregar, avisar, abrirPastas }) {
  const r = useRef(null);
  const [, setTique] = useState(0);
  const mostrar = useCallback(() => setTique(t => t + 1), []);
  const relogio = useRef(0);
  const salvando = useRef(null);
  const dep = useRef({});
  dep.current = { ultimo, gravar, anexos, recarregar, avisar, abrirPastas };
  const [pergunta, setPergunta] = useState(null);

  const salvar = useCallback(async (explicito = false) => {
    while (salvando.current) await salvando.current;
    const d = r.current;
    if (!d || (d.version === d.savedVersion && (d.id || !explicito))) return true;
    clearTimeout(relogio.current);
    const versao = d.version, titulo = d.title.trim(), pasta = d.folder, tipo = d.type, texto = d.markdown;
    const id = d.id || crypto.randomUUID();
    let caminho = "", validou = false;
    d.error = "";
    d.saving = true;
    mostrar();
    const vez = (async () => {
      try {
        await dep.current.gravar(atual => {
          const original = atual.notes.find(n => n.id === d.id);
          // título importado com ":" etc. continua salvando o texto; só um título novo precisa ser válido
          if (titulo !== (original && original.title) && !nameIsValid(titulo)) throw new Error("Informe um título válido para salvar a nota.");
          caminho = original && titulo === original.title && pasta === original.folder ? original.path : notePath(pasta, titulo);
          caminhoLivre(atual, dep.current.anexos, caminho, d.id);
          validou = true;
          const nota = { id, title: titulo, folder: pasta, path: caminho, type: tipo, markdown: texto, updatedAt: Date.now() };
          return { ...atual, notes: trocar(atual.notes, nota) };
        });
        Object.assign(d, { id, path: caminho, savedVersion: versao });
        dep.current.abrirPastas(ancestors(pasta));
        return true;
      } catch (e) {
        d.error = erroDe(e);
        if (validou) { dep.current.avisar(d.error, "erro"); dep.current.recarregar(); }
        return false;
      } finally {
        d.saving = false;
        if (r.current === d) mostrar();
      }
    })();
    salvando.current = vez;
    try { return await vez; } finally { if (salvando.current === vez) salvando.current = null; }
  }, [mostrar]);

  const agendar = useCallback(() => {
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => { salvar(false); }, 650);
  }, [salvar]);

  const mudar = useCallback(campos => {
    const d = r.current;
    if (!d) return;
    Object.assign(d, campos);
    d.version += 1;
    d.error = "";
    mostrar();
    agendar();
  }, [mostrar, agendar]);

  const mudarTipo = useCallback(tipo => {
    const d = r.current;
    if (!d) return;
    const campos = { type: tipo };
    if (d.isNew) {
      const c = dep.current.ultimo();
      campos.folder = c && c.folders.includes(noteFolders[tipo]) ? noteFolders[tipo] : "";
      if (tipo === "case" && !d.markdown.trim()) campos.markdown = CASE_TEMPLATE;
    }
    mudar(campos);
  }, [mudar]);

  const perguntar = useCallback(erro => new Promise(ok => {
    setPergunta({ erro, responder: v => { setPergunta(null); ok(v); } });
  }), []);

  const descarregar = useCallback(async () => {
    const d = r.current;
    while (d && r.current === d && d.version !== d.savedVersion) {
      if (!(await salvar(false))) return perguntar(d.error);
    }
    return true;
  }, [salvar, perguntar]);

  const abrir = useCallback(async (id, tipo = "note", ler = false, secao = "") => {
    if (!(await descarregar())) return false;
    const c = dep.current.ultimo();
    if (!c) return false;
    const original = id ? c.notes.find(n => n.id === id) : undefined;
    if (id && !original) return false;
    clearTimeout(relogio.current);
    const d = startNote(c, original, tipo);
    if (ler || secao) d.mode = "read";
    serie += 1;
    Object.assign(d, { serial: serie, secao, esticou: !r.current });
    r.current = d;
    mostrar();
    return true;
  }, [descarregar, mostrar]);

  const concluir = useCallback(async () => {
    const d = r.current;
    if (!d) return null;
    if (!(await descarregar()) || r.current !== d) return null;
    clearTimeout(relogio.current);
    r.current = null;
    mostrar();
    return d.id;
  }, [descarregar, mostrar]);

  const apagar = useCallback(async () => {
    const d = r.current;
    if (!d || !d.id) return;
    while (salvando.current) await salvando.current;
    clearTimeout(relogio.current);
    try {
      await dep.current.gravar(atual => ({ ...atual, notes: atual.notes.filter(n => n.id !== d.id) }));
    } catch (e) {
      dep.current.avisar(erroDe(e), "erro");
      dep.current.recarregar();
      return;
    }
    if (r.current === d) { r.current = null; mostrar(); }
    dep.current.avisar("Nota apagada.");
  }, [mostrar]);

  const modo = useCallback(m => {
    const d = r.current;
    if (!d || d.mode === m) return;
    d.mode = m;
    d.secao = "";
    mostrar();
  }, [mostrar]);

  useEffect(() => {
    const sair = ev => {
      const d = r.current;
      if (d && d.version !== d.savedVersion) { ev.preventDefault(); ev.returnValue = true; }
    };
    window.addEventListener("beforeunload", sair);
    return () => {
      window.removeEventListener("beforeunload", sair);
      clearTimeout(relogio.current);
      const d = r.current;
      // saiu da tela ou trocou de canal pelo endereço: ainda tenta guardar o que foi escrito
      if (d && d.version !== d.savedVersion) salvar(false);
    };
  }, [salvar]);

  return { rascunho: r.current, abrir, mudar, mudarTipo, modo, salvar, descarregar, concluir, apagar, pergunta };
}

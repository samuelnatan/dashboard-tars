// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Clapperboard, Copy, Film, Folder, Images, Music, Pencil, Save, Trash2 } from "lucide-react";
import Janela from "./Janela.jsx";
import { useAvisar } from "./avisos.jsx";
import { hrefDe } from "../rota.js";
import { api } from "../api.js";
import { configurar, U } from "../projeto.js";
import { listarPastas, porNaPasta } from "../telas/projeto/dados.js";

// menu "Mais" do projeto
export default function ProjetoMenu({ id, aoRenomear, aoPasta }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (ref.current && !ref.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => { if (ev.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  const escolher = f => () => { setAberto(false); f(); };
  return (
    <div className="menu-mais" ref={ref}>
      <button type="button" className="bt bt-pequeno" aria-expanded={aberto} aria-haspopup="menu" onClick={() => setAberto(a => !a)}>
        Mais <ChevronDown className="ico ico-p" />
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div className="menu-mais-lista" role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
            {/* telas do projeto que não estão na trilha das 9 etapas */}
            {id && (
              <>
                <a role="menuitem" href={hrefDe("/p/" + U(id) + "/direcao")}><Clapperboard className="ico ico-p" />Direção visual e storyboard</a>
                <a role="menuitem" href={hrefDe("/p/" + U(id) + "/cenas")}><Images className="ico ico-p" />Cenas e materiais</a>
                <a role="menuitem" href={hrefDe("/p/" + U(id) + "/audio")}><Music className="ico ico-p" />Áudio e legenda</a>
                <a role="menuitem" href={hrefDe("/p/" + U(id) + "/linha")}><Film className="ico ico-p" />Linha do tempo</a>
                <hr />
              </>
            )}
            <button type="button" role="menuitem" onClick={escolher(aoRenomear)}><Pencil className="ico ico-p" />Renomear</button>
            <button type="button" role="menuitem" disabled aria-disabled="true"><Copy className="ico ico-p" />Duplicar configurações<span className="selo selo-breve">em breve</span></button>
            <button type="button" role="menuitem" disabled aria-disabled="true"><Save className="ico ico-p" />Salvar como predefinição<span className="selo selo-breve">em breve</span></button>
            <button type="button" role="menuitem" onClick={escolher(aoPasta)}><Folder className="ico ico-p" />Pôr numa pasta</button>
            <hr />
            <a role="menuitem" className="perigo" href={hrefDe("/projetos")} title="Abre Pastas e projetos, onde você escreve deletar para confirmar">
              <Trash2 className="ico ico-p" />Excluir o vídeo (vai para a Lixeira)
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// com o roteiro pronto, renomear troca só o nome do vídeo (pasta, descrição, capa): trocar o tema refazia o roteiro,
// a voz e o render (revisão 11/12); antes do roteiro, o nome é o tema que a pesquisa usa
export function JanelaRenomear({ id, titulo, soNome, aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const [t, setT] = useState(titulo || "");
  const [ocupado, setOcupado] = useState(false);
  async function salvar() {
    const x = t.trim();
    if (!x) { avisar("O tema não pode ficar vazio.", "erro"); return; }
    setOcupado(true);
    try {
      await (soNome ? api(`/api/projetos/${U(id)}/renomear`, { titulo: x }) : configurar(id, { titulo: x }));
      avisar(soNome ? "Vídeo renomeado." : "Salvo no projeto."); aoSalvo(); aoFechar();
    }
    catch (e) { avisar(e.message, "erro"); setOcupado(false); }
  }
  return (
    <Janela titulo="Renomear o vídeo" aoFechar={aoFechar} pe={<>
      <button type="button" className="bt" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={salvar} disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar"}</button>
    </>}>
      <div className="campo-bloco">
        <label className="rotulo" htmlFor="pj-renomear">{soNome ? "Nome do vídeo" : "Tema"}</label>
        <input className="campo" id="pj-renomear" maxLength={160} value={t} onChange={ev => setT(ev.target.value)}
          onKeyDown={ev => { if (ev.key === "Enter") salvar(); }} />
      </div>
    </Janela>
  );
}

export function JanelaPasta({ id, pastaAtual, aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const [pastas, setPastas] = useState(null);
  const [erro, setErro] = useState("");
  const [escolha, setEscolha] = useState(pastaAtual || "");
  const [nova, setNova] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ler = useCallback(() => { setErro(""); listarPastas().then(setPastas).catch(e => setErro(e.message)); }, []);
  useEffect(() => { ler(); }, [ler]);
  async function salvar() {
    const v = escolha === "__nova" ? nova.trim() : escolha;
    if (escolha === "__nova" && !v) { avisar("Escreva o nome da pasta nova.", "erro"); return; }
    setOcupado(true);
    try { await porNaPasta(id, v); avisar(v ? `Na pasta “${v}”.` : "Tirado da pasta."); aoSalvo(); aoFechar(); }
    catch (e) { avisar(e.message, "erro"); setOcupado(false); }
  }
  const lista = [...new Set(["", ...(pastas || []), ...(pastaAtual ? [pastaAtual] : [])])];
  return (
    <Janela titulo="Pôr numa pasta" aoFechar={aoFechar} pe={<>
      <button type="button" className="bt" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={salvar} disabled={ocupado || !pastas}>{ocupado ? "Guardando…" : "Pôr na pasta"}</button>
    </>}>
      {erro ? (
        <div className="proj-aviso erro" role="alert"><p>Não deu para ler as pastas: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button></div>
      ) : !pastas ? <p className="texto-p" role="status">Lendo as pastas…</p> : (
        <div className="campo-bloco">
          <label className="rotulo" htmlFor="pj-pasta">Pasta</label>
          <select className="campo" id="pj-pasta" value={escolha} onChange={ev => setEscolha(ev.target.value)}>
            {lista.map(n => <option key={n || "-"} value={n}>{n || "(sem pasta)"}</option>)}
            <option value="__nova">+ Nova pasta…</option>
          </select>
          {escolha === "__nova" && <>
            <label className="rotulo" htmlFor="pj-pasta-nova">Nome da pasta nova</label>
            <input className="campo" id="pj-pasta-nova" maxLength={60} placeholder="ex.: nome do canal" value={nova} onChange={ev => setNova(ev.target.value)} />
          </>}
        </div>
      )}
    </Janela>
  );
}

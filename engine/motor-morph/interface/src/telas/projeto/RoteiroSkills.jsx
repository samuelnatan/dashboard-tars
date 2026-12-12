// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, GitCompare, Plus, Upload } from "lucide-react";
import { api } from "../../api.js";
import { configurar } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Janela from "../../casco/Janela.jsx";
import RoteiroSkillFicha, { SKILL_FICHA } from "./RoteiroSkillFicha.jsx";

const ANTIGAS = ["conferir", "revisar", "fala_natural"];
// mesma leitura de normSk em index.html: projeto antigo com uma das antigas ligada = Motor MORPH Nerd ligada
function normSk(s) {
  s = s || {};
  const a = ANTIGAS.filter(k => k in s);
  return { planejar: s.planejar ?? true, pesquisar: s.pesquisar ?? true, motor_morph_nerd: "motor_morph_nerd" in s ? !!s.motor_morph_nerd : (a.length ? a.some(k => s[k]) : true) };
}

function Linha({ nome, selo, seloCls, meta, ligada, escolhida, aoEscolher, aoLigar, acao }) {
  return (
    <li className={"linha rt-sk" + (ligada ? "" : " desligada") + (escolhida ? " escolhida" : "")}>
      <button type="button" className="linha-texto rt-sk-nome" aria-pressed={escolhida} onClick={aoEscolher} title="Ver o que faz e o texto enviado à IA">
        <span className="rt-sk-titulo"><span className="reticencias">{nome}</span><span className={"selo " + (seloCls || "")}>{selo}</span></span>
        <span className="linha-meta">{meta}</span>
      </button>
      <div className="linha-fim">
        {acao}
        <label className="chave">
          <input type="checkbox" role="switch" checked={ligada} onChange={ev => aoLigar(ev.target.checked)} aria-label={`Usar ${nome} neste vídeo`} />
          <span className="trilho" aria-hidden="true" />
        </label>
      </div>
    </li>
  );
}

// janela "Configurar skills do roteiro" (modalSkills de index.html): só grava no projeto ao tocar em Salvar
export default function RoteiroSkills({ p, id, abaInicial, aoFechar, aoSalvo }) {
  const avisar = useAvisar();
  const e = p.entrada || {};
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [liga, setLiga] = useState(() => normSk(e.skills));
  const [ativas, setAtivas] = useState(() => ({ ...(e.skills_versao || {}) }));
  const [guias, setGuias] = useState(() => [...(e.guias || [])]);
  const [loopSeg, setLoopSeg] = useState(() => String(e.loop_seg || 120));
  const [aba, setAba] = useState(abaInicial === "minhas" ? "minhas" : "prontas");
  const [sel, setSel] = useState("pesquisar");
  const [modo, setModo] = useState("");
  const [rascunho, setRascunho] = useState({ nome: "", texto: "" });
  const [ocupado, setOcupado] = useState("");
  const [msg, setMsg] = useState("");
  const arq = useRef(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const ler = useCallback(async () => {
    setErro("");
    try { const r = await api("/api/skills"); if (vivo.current) setD(r); }
    catch (x) { if (vivo.current) setErro(x.message); }
  }, []);
  useEffect(() => { ler(); }, [ler]);

  const copiaAtiva = base => d.copias.find(x => x.base === base && x.id === ativas[base]);
  const baseDe = k => (k.startsWith("g:") ? "planejar" : k);
  const escolher = k => { setSel(k); setModo(""); setMsg(""); };
  const ligar = (k, v) => {
    if (!k.startsWith("g:")) { setLiga(l => ({ ...l, [k]: v })); return; }
    const g = k.slice(2);
    setGuias(gs => (v ? [...gs.filter(x => x !== g), g] : gs.filter(x => x !== g)));
  };
  const comecar = (base, texto, nome) => {
    setSel(base); setAba("prontas"); setModo("editar"); setMsg("");
    setRascunho({ nome: String(nome || "").slice(0, 60), texto: String(texto || "").slice(0, 8000) });
  };
  const criar = (k = sel) => { const b = baseDe(k); comecar(b, (copiaAtiva(b) || d.originais[b] || {}).instrucao, `${SKILL_FICHA[b].titulo} (minha)`); };
  const usarCopia = x => { setAtivas(a => ({ ...a, [x.base]: x.id })); setSel(x.base); setAba("prontas"); setModo(""); setMsg(`"${x.nome}" em uso neste vídeo (salve a configuração).`); };

  async function importar(ev) {
    const alvo = ev.target, a = alvo.files && alvo.files[0];
    if (!a) return;
    try { comecar(baseDe(sel), await a.text(), a.name.replace(/\.(md|txt)$/i, "")); }
    catch (x) { avisar("Não consegui ler o arquivo: " + x.message, "erro"); }
    finally { alvo.value = ""; }
  }
  async function salvarCopia() {
    setOcupado("copia");
    try {
      const n = await api("/api/skills/copia", { base: sel, nome: rascunho.nome, instrucao: rascunho.texto });
      if (!vivo.current) return;
      setD(x => ({ ...x, copias: [...x.copias.filter(c => c.id !== n.id), n] }));
      setAtivas(a => ({ ...a, [sel]: n.id }));
      setModo("");
      setMsg("Cópia criada e em uso neste projeto (salve a configuração).");
    } catch (x) { avisar(x.message, "erro"); }
    finally { if (vivo.current) setOcupado(""); }
  }
  async function copiar(t) {
    try { await navigator.clipboard.writeText(t); setMsg("Instruções copiadas."); }
    catch (x) { avisar("Não consegui copiar. Selecione o texto e copie à mão.", "erro"); }
  }
  async function salvar() {
    setOcupado("salvar");
    try {
      await configurar(id, { skills: liga, skills_versao: ativas, guias, loop_seg: Math.max(45, Math.min(300, +loopSeg || 120)) });
      avisar("Skills do roteiro salvas neste vídeo.");
      if (aoSalvo) aoSalvo();
      aoFechar();
    } catch (x) { avisar(x.message, "erro"); if (vivo.current) setOcupado(""); }
  }

  let corpo;
  if (erro) {
    corpo = (
      <div className="rt-cap-erro" role="alert">
        <p className="rt-erro">Não consegui ler as skills: {erro}</p>
        <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button>
      </div>
    );
  } else if (!d) {
    corpo = <p className="texto-p" role="status">Lendo as skills…</p>;
  } else {
    const linhaSkill = k => {
      const f = SKILL_FICHA[k], o = d.originais[k];
      if (!f || !o) return null;
      const cp = copiaAtiva(k);
      return (
        <Linha key={k} nome={f.titulo} selo={cp ? "Minha versão" : "Pronta"} seloCls={cp ? "rt-selo-minha" : ""}
          meta={`${cp ? cp.nome : "versão " + (o.versao || "—")} · ${f.entrega}`} ligada={!!liga[k]} escolhida={sel === k}
          aoEscolher={() => escolher(k)} aoLigar={v => ligar(k, v)}
          acao={cp ? (
            <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => { setSel(k); setModo("comparar"); setMsg(""); }}>
              <GitCompare className="ico ico-p" />Comparar alterações
            </button>
          ) : (
            <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => criar(k)}><Copy className="ico ico-p" />Criar versão própria</button>
          )} />
      );
    };
    const guiasVis = d.guias.filter(x => x.onde !== "fora");
    corpo = (
      <>
        <div className="fila">
          <button type="button" className="bt bt-pequeno" onClick={() => criar()} disabled={!!ocupado}><Plus className="ico ico-p" />Criar skill</button>
          <button type="button" className="bt bt-pequeno" onClick={() => arq.current && arq.current.click()} disabled={!!ocupado}><Upload className="ico ico-p" />Importar .md</button>
        </div>
        <div className="segmentos rt-sk-abas" role="tablist" aria-label="Quais skills">
          <button type="button" role="tab" aria-selected={aba === "prontas"} className={aba === "prontas" ? "ativo" : ""} onClick={() => { setAba("prontas"); setModo(""); }}>Prontas</button>
          <button type="button" role="tab" aria-selected={aba === "minhas"} className={aba === "minhas" ? "ativo" : ""} onClick={() => { setAba("minhas"); setModo(""); }}>
            Minhas skills<span className="rt-sk-conta">{d.copias.length}</span>
          </button>
        </div>
        {aba === "prontas" ? (
          <>
            <div className="rt-sk-cab"><span className="rotulo">Antes de escrever</span><span className="texto-p">Ligadas entram no texto enviado à IA.</span></div>
            <ul className="linhas rt-sk-lista">{["planejar", "pesquisar"].map(k => linhaSkill(k))}</ul>
            <div className="rt-sk-cab"><span className="rotulo">Depois de escrever</span></div>
            <ul className="linhas rt-sk-lista">{linhaSkill("motor_morph_nerd")}</ul>
            {guiasVis.length > 0 && (
              <>
                <div className="rt-sk-cab"><span className="rotulo">Guias de escrita · opcionais</span><span className="texto-p">Só os ligados vão para a IA.</span></div>
                <ul className="linhas rt-sk-lista">
                  {guiasVis.map(g => (
                    <Linha key={g.id} nome={g.nome} selo="Guia" seloCls="selo-breve" ligada={guias.includes(g.id)} escolhida={sel === "g:" + g.id}
                      meta={`${g.onde === "plano" ? "Ao planejar" : "Ao escrever cada parte"} · ${g.disponivel ? "arquivo encontrado" : "arquivo não encontrado"}`}
                      aoEscolher={() => escolher("g:" + g.id)} aoLigar={v => ligar("g:" + g.id, v)} />
                  ))}
                </ul>
              </>
            )}
            <RoteiroSkillFicha d={d} sel={sel} ativas={ativas} modo={modo} rascunho={rascunho} ocupado={ocupado} loopSeg={loopSeg}
              aoAtiva={v => { setAtivas(a => ({ ...a, [sel]: v })); setModo(""); }} aoModo={setModo} aoRascunho={setRascunho}
              aoSalvarCopia={salvarCopia} aoCriar={() => criar()} aoCopiar={copiar} aoLoop={setLoopSeg} />
          </>
        ) : d.copias.length ? (
          <ul className="linhas rt-sk-lista">
            {d.copias.map(x => {
              const base = SKILL_FICHA[x.base], uso = ativas[x.base] === x.id, existe = !!(base && d.originais[x.base]);
              return (
                <li key={x.id} className="linha rt-sk">
                  <div className="linha-texto rt-sk-nome">
                    <span className="rt-sk-titulo"><span className="reticencias">{x.nome}</span>{uso && <span className="selo selo-ok">em uso</span>}</span>
                    <span className="linha-meta">baseada em {base ? base.titulo : x.base}{x.criada ? ` · criada em ${x.criada}` : ""}</span>
                  </div>
                  <div className="linha-fim">
                    <button type="button" className="bt bt-pequeno" onClick={() => usarCopia(x)} disabled={!existe}
                      title={existe ? undefined : "Skill antiga: não é mais usada ao escrever"}>{uso ? "Ver o texto" : "Usar neste vídeo"}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="texto-p rt-sk-vazio">Nenhuma skill própria ainda. Use "Criar versão própria" ou "Importar .md".</p>
        )}
      </>
    );
  }

  const pe = (
    <>
      <span className="texto-p rt-sk-msg" role="status">{msg}</span>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={salvar} disabled={!d || !!ocupado || modo === "editar"}
        title={modo === "editar" ? "Salve ou cancele a cópia antes" : undefined}>{ocupado === "salvar" ? "Salvando…" : "Salvar"}</button>
    </>
  );

  return (
    <Janela titulo="Configurar skills do roteiro" aoFechar={aoFechar} pe={pe}>
      <div className="rt-skills">
        <p className="texto-p">Consulte as instruções prontas e crie suas próprias versões. Cada skill tem sua etapa e sua entrega.</p>
        {corpo}
        <input ref={arq} type="file" accept=".md,.txt" hidden onChange={importar} />
      </div>
    </Janela>
  );
}

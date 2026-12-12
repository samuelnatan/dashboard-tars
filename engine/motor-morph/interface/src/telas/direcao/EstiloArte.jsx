// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, Copy, LayoutGrid, Palette, Pencil } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { copiarEstiloArte, lerEstilosArte } from "./dados.js";

const GRUPOS = [["predef", "Predefinições"], ["meus", "Meus estilos"]];
const corDe = s => {
  const c = s.cores || [];
  return c.length < 2 ? undefined : { background: `radial-gradient(circle at 70% 30%, ${c[1]}cc, transparent 55%), linear-gradient(135deg, ${c[0]}, ${c[1]})` };
};

export default function EstiloArte({ id, p, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const e = p.entrada || {}, ea = e.estilo_arte || {}, busca = e.busca || {};
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [grupo, setGrupo] = useState("predef");
  const [fam, setFam] = useState(null);
  const [sel, setSel] = useState(ea.id || null);
  const [editar, setEditar] = useState(false);
  const [txt, setTxt] = useState({ imagem: "", video: "", nome: "" });
  const [ocupado, setOcupado] = useState("");

  const ler = useCallback(async () => {
    try { setLista(await lerEstilosArte()); setErro(""); } catch (er) { setErro(er.message || String(er)); }
  }, []);
  useEffect(() => { ler(); }, [ler]);

  const todos = lista || [];
  const base = todos.filter(x => (grupo === "meus" ? x.proprio : x.grupo === "motor_morph"));
  const fams = [...new Set(base.map(x => x.familia))];
  const selAtual = todos.find(x => x.id === sel);
  const famV = fam && fams.includes(fam) ? fam : selAtual && fams.includes(selAtual.familia) ? selAtual.familia : fams[0];
  const vars = base.filter(x => x.familia === famV);
  const s = vars.find(x => x.id === sel) || vars[0];
  const emUso = todos.find(x => x.id === ea.id);

  const gravar = async (nome, campos, ok) => {
    setOcupado(nome);
    try { await configurar(id, campos); avisar(ok); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };
  const salvarCopia = async corpo => {
    setOcupado("copia");
    try {
      const n = await copiarEstiloArte(corpo);
      avisar("Cópia própria criada. O original não muda.");
      await ler();
      setGrupo("meus"); setFam(n.familia); setSel(n.id); setEditar(false);
    } catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };
  const comecarEdicao = () => { setTxt({ imagem: s.imagem || "", video: s.video || "", nome: `${s.variante} (minha)` }); setEditar(true); };

  return (
    <section className="cartao compacto" data-fn="pr_estilo_arte">
      <div className="cartao-cab"><span className="rotulo">Estilo das imagens geradas</span><Palette className="ico ico-p" /></div>
      {!lista ? (erro ? (
        <div className="dv-erro" role="alert"><span className="texto-p dica-erro">Não deu para ler os estilos: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button></div>
      ) : <p className="texto-p" role="status">Carregando os estilos…</p>) : (
        <>
          <LayoutGroup id="dv-grupo-arte">
            <div className="segmentos seg-anim" role="radiogroup" aria-label="Quais estilos mostrar">
              {GRUPOS.map(([k, n]) => (
                <button key={k} type="button" role="radio" aria-checked={grupo === k} className={grupo === k ? "ativo" : ""}
                  onClick={() => { setGrupo(k); setFam(null); setEditar(false); }}>
                  {grupo === k && <motion.span layoutId="dv-grupo-pilula" className="seg-pilula" aria-hidden="true"
                    transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                  {n}
                </button>
              ))}
            </div>
          </LayoutGroup>

          {!fams.length ? (
            <p className="texto-p">{grupo === "meus" ? "Nenhuma cópia própria ainda: escolha uma predefinição e use Criar cópia." : "Nenhum estilo encontrado."}</p>
          ) : (
            <>
              <label className="dv-cg"><span className="rotulo">Família</span>
                <select className="campo" value={famV} onChange={ev => { setFam(ev.target.value); setSel(null); setEditar(false); }}>
                  {fams.map(x => <option key={x} value={x}>{x}</option>)}
                </select></label>
              <label className="dv-cg"><span className="rotulo">Variante</span>
                <select className="campo" value={s ? s.id : ""} onChange={ev => { setSel(ev.target.value); setEditar(false); }}>
                  {vars.map(x => <option key={x.id} value={x.id}>{x.variante}{x.proprio ? " · minha cópia" : ""}{ea.id === x.id ? " · no projeto" : ""}</option>)}
                </select></label>
            </>
          )}

          {s && (
            <>
              <span className="dv-cor" aria-hidden="true" style={corDe(s)} />
              <p className="texto-p">Cores de referência. Selecionar um estilo não gera nenhuma mídia.</p>
              <label className="dv-cg"><span className="rotulo">Texto para imagem</span>
                <textarea className="campo" rows={3} readOnly={!editar} value={editar ? txt.imagem : s.imagem || ""}
                  onChange={ev => setTxt(x => ({ ...x, imagem: ev.target.value }))} /></label>
              <label className="dv-cg"><span className="rotulo">Texto para vídeo</span>
                <textarea className="campo" rows={2} readOnly={!editar} placeholder="(este estilo não tem texto de vídeo)" value={editar ? txt.video : s.video || ""}
                  onChange={ev => setTxt(x => ({ ...x, video: ev.target.value }))} /></label>
              {editar && (
                <label className="dv-cg"><span className="rotulo">Nome da cópia</span>
                  <input className="campo" value={txt.nome} onChange={ev => setTxt(x => ({ ...x, nome: ev.target.value }))} /></label>
              )}
              <details className="dv-origem">
                <summary className="texto-p">Ver origem</summary>
                <dl>
                  <div><dt>Origem</dt><dd>{s.origem || "—"}</dd></div>
                  <div><dt>ID</dt><dd>{s.id}</dd></div>
                  {s.versao && <div><dt>Versão</dt><dd>{s.versao}</dd></div>}
                  {s.fonte && <div><dt>Pasta</dt><dd>{s.fonte}</dd></div>}
                  {s.base && <div><dt>Cópia de</dt><dd>{s.base}</dd></div>}
                </dl>
                <p className="texto-p">Imagem usa o texto de imagem; vídeo gerado usa o texto de vídeo. Editar cria uma cópia própria; o original não muda.</p>
              </details>
              <div className="fila">
                <button type="button" className="bt bt-pequeno bt-principal" disabled={bloqueado || !!ocupado || ea.id === s.id}
                  onClick={() => gravar("usar", { estilo_arte: { id: s.id, tipo: ea.tipo || "imagem" } }, "Estilo das imagens em uso.")}>
                  <Check className="ico ico-p" />{ea.id === s.id ? "Em uso no projeto" : ocupado === "usar" ? "Salvando…" : "Usar este estilo"}</button>
                {editar ? (
                  <>
                    <button type="button" className="bt bt-pequeno" disabled={!!ocupado || !txt.nome.trim()}
                      onClick={() => salvarCopia({ base: s.id, variante: txt.nome, imagem: txt.imagem, video: txt.video })}>
                      {ocupado === "copia" ? "Salvando…" : "Salvar cópia própria"}</button>
                    <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setEditar(false)}>Cancelar edição</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="bt bt-fantasma bt-pequeno" disabled={!!ocupado}
                      onClick={() => salvarCopia({ base: s.id, variante: `${s.variante} (minha)`, imagem: s.imagem || "", video: s.video || "" })}>
                      <Copy className="ico ico-p" />{ocupado === "copia" ? "Criando…" : "Criar cópia"}</button>
                    <button type="button" className="bt bt-fantasma bt-pequeno" onClick={comecarEdicao}><Pencil className="ico ico-p" />Editar como cópia</button>
                  </>
                )}
                <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Nenhum gerador com adaptador configurado">
                  <LayoutGrid className="ico ico-p" />Gerar amostras<span className="selo selo-breve">em breve</span></button>
              </div>
            </>
          )}

          <p className="texto-p" role="status">{emUso ? `Em uso: ${emUso.familia} · ${emUso.variante}` : ea.id ? `Em uso: ${ea.id}` : "Hoje: o estilo de imagem do canal."}</p>
          {ea.id && (
            <button type="button" className="bt bt-fantasma bt-pequeno" disabled={bloqueado || !!ocupado}
              onClick={() => gravar("canal", { estilo_arte: { id: null, tipo: ea.tipo || "imagem" } }, "De volta ao estilo do canal.")}>
              Voltar ao estilo do canal</button>
          )}
          <p className="texto-p">Trocar o estilo refaz só as imagens geradas e o render; a voz e o roteiro ficam.</p>

          <div className="dv-sep" aria-hidden="true" />
          <label className="dv-cg"><span className="rotulo">Tipo de mídia gerada</span>
            <select className="campo" value={ea.tipo || "imagem"} disabled={bloqueado || !!ocupado}
              onChange={ev => gravar("tipo", { estilo_arte: { ...ea, id: ea.id || null, tipo: ev.target.value } }, "Tipo de mídia salvo.")}>
              <option value="imagem">Imagem estática</option><option value="video">Vídeo gerado</option><option value="misto">Misto</option>
            </select></label>
          {(ea.tipo || "imagem") !== "imagem" && (
            <p className="texto-p">Vídeo gerado depende de um serviço externo com adaptador (pendente). As cenas geradas saem como imagem com movimento de câmera.</p>
          )}
          <label className="dv-cg"><span className="rotulo">Origem do material</span>
            <select className="campo" value={busca.origem || "combinacao"} disabled={bloqueado || !!ocupado}
              onChange={ev => gravar("origem", { busca: { ...busca, origem: ev.target.value } }, "Origem do material salva.")}>
              <option value="combinacao">Combinação</option><option value="real">Só material real</option><option value="gerada">Só mídia gerada</option>
            </select></label>
        </>
      )}
    </section>
  );
}

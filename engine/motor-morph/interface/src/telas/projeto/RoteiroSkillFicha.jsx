// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Copy, GitCompare } from "lucide-react";
import { fmt } from "./comum.js";

// mesmas fichas de SKILL_FICHA em index.html (o texto real vem do servidor)
export const SKILL_FICHA = {
  planejar: { titulo: "Planejar a história", entrega: "Promessa, gancho e blocos", faz: "Lê o título e planeja a promessa, o ponto alto, o gancho e os blocos antes de escrever.",
    passos: ["Descobrir a promessa do título e o ponto alto.", "Escrever o gancho dos primeiros segundos.", "Dividir em blocos com o que prende cada um."] },
  pesquisar: { titulo: "Buscar fatos reais na internet", entrega: "Fatos, fontes e alertas", faz: "Pesquisa o assunto antes do roteiro e separa fatos verificáveis, fontes e divergências.",
    passos: ["Pesquisar em fontes confiáveis.", "Reunir de 8 a 12 fatos com links.", "Sinalizar dúvidas e versões divergentes."] },
  motor_morph_nerd: { titulo: "Motor MORPH Nerd", entrega: "Achados com a frase corrigida e roteiro pronto para a voz", faz: "Em três partes: confere números, datas, nomes e citações; tira o que faz a pessoa sair do vídeo; e deixa o texto pronto para ser ouvido, sem os tiques de texto de IA.",
    passos: ["Parte 1: comparar cada afirmação com os fatos pesquisados e corrigir o que não se sustenta.", "Parte 2: apontar só o que faz o espectador sair e reescrever o trecho.", "Parte 3: reescrever o roteiro para a voz, mantendo fatos, ordem e tamanho."] },
};

// detalhe da escolhida: texto real enviado à IA, a cópia em edição ou a comparação com o original
export default function RoteiroSkillFicha({ d, sel, ativas, modo, rascunho, ocupado, loopSeg, aoAtiva, aoModo, aoRascunho, aoSalvarCopia, aoCriar, aoCopiar, aoLoop }) {
  if (sel.startsWith("g:")) {
    const g = d.guias.find(x => "g:" + x.id === sel);
    if (!g) return null;
    const loop = Math.max(45, Math.min(300, +loopSeg || 120));
    return (
      <section className="rt-envio" aria-label={`Guia ${g.nome}`}>
        <div className="rt-envio-cab">
          <div>
            <div className="rt-envio-titulo">{g.nome}<span className="selo selo-breve">Guia</span></div>
            <div className="texto-p">{g.onde === "plano" ? "Ao planejar" : "Ao escrever cada parte"} · {g.funcao} · {g.disponivel ? "arquivo encontrado" : "arquivo não encontrado"}</div>
          </div>
        </div>
        <div className="rt-envio-corpo">
          <p>{g.explicacao}</p>
          {g.id === "loops" && (
            <label className="rt-sk-campo">
              <span className="rotulo">Duração de cada loop (segundos)</span>
              <input type="number" className="campo rt-sk-loop" min={45} max={300} step={15} value={loopSeg} onChange={ev => aoLoop(ev.target.value)} />
              <span className="texto-p">≈ {fmt(Math.round(loop * 15))} caracteres com espaços por loop (cada bloco do plano vira um loop). Padrão: 120 s.</span>
            </label>
          )}
          <p className="texto-p">O guia completo vai junto do pedido quando ligado. Só os guias ligados vão para a IA, nunca todos juntos.</p>
        </div>
      </section>
    );
  }

  const o = d.originais[sel], f = SKILL_FICHA[sel];
  if (!o || !f) return null;
  const copias = d.copias.filter(x => x.base === sel), copia = copias.find(x => x.id === ativas[sel]);
  const original = o.instrucao || "";

  if (modo === "editar") {
    return (
      <section className="rt-envio" aria-label="Nova versão da skill">
        <div className="rt-envio-cab"><div>
          <div className="rt-envio-titulo">Nova versão de {f.titulo}</div>
          <div className="texto-p">A cópia recebe ID próprio; o original não muda.</div>
        </div></div>
        <div className="rt-envio-corpo">
          <label className="rt-sk-campo"><span className="rotulo">Nome da cópia</span>
            <input className="campo" maxLength={60} value={rascunho.nome} onChange={ev => aoRascunho({ ...rascunho, nome: ev.target.value })} /></label>
          <label className="rt-sk-campo"><span className="rotulo">Instruções enviadas à IA</span>
            <textarea className="campo rt-sk-texto" maxLength={8000} value={rascunho.texto} onChange={ev => aoRascunho({ ...rascunho, texto: ev.target.value })} /></label>
          <p className="texto-p">{fmt(rascunho.texto.length)} / 8.000 caracteres · pelo menos 20.</p>
          <div className="fila rt-sk-acoes">
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => aoModo("")} disabled={!!ocupado}>Cancelar</button>
            <button type="button" className="bt bt-principal bt-pequeno" onClick={aoSalvarCopia} disabled={!!ocupado || rascunho.texto.trim().length < 20}>
              {ocupado === "copia" ? "Salvando…" : "Salvar a cópia"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (modo === "comparar" && copia) {
    return (
      <section className="rt-envio" aria-label="Comparar alterações">
        <div className="rt-envio-cab"><div>
          <div className="rt-envio-titulo">Comparar alterações · {f.titulo}</div>
          <div className="texto-p">O texto original do MOTOR MORPH ao lado da sua versão.</div>
        </div></div>
        <div className="comparar rt-sk-comparar">
          <div className="versao">
            <div className="versao-cab"><strong>Original</strong><span className="texto-p">versão {o.versao || "—"} · {fmt(original.length)} caracteres</span></div>
            <p>{original}</p>
          </div>
          <div className="versao atual">
            <div className="versao-cab"><strong className="reticencias">{copia.nome}</strong><span className="texto-p">{fmt((copia.instrucao || "").length)} caracteres</span></div>
            <p>{copia.instrucao}</p>
          </div>
        </div>
        <div className="fila rt-sk-acoes">
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => aoModo("")}>Voltar ao texto</button>
          <button type="button" className="bt bt-pequeno" onClick={() => aoAtiva("")}>Usar o original neste vídeo</button>
        </div>
      </section>
    );
  }

  const texto = (copia ? copia.instrucao : original) || "";
  const origem = copia ? `Cópia própria · origem: ${o.nome}` : o.origem;
  const versao = (copia ? "" : o.versao) || "própria";
  return (
    <>
      <div className="rt-sk-info texto-p">
        <span><b>Quando:</b> {o.momento === "antes" ? "Antes de escrever" : "Depois de escrever"}</span>
        <span><b>Entrega:</b> {f.entrega}</span>
        <span><b>Internet:</b> {o.web || sel === "motor_morph_nerd" ? "Permitida" : "Não usa"}</span>
      </div>
      <p className="texto-p">{f.faz}</p>
      <ol className="rt-sk-passos">{f.passos.map(x => <li key={x}>{x}</li>)}</ol>
      <section className="rt-envio" aria-label="Texto real enviado à IA">
        <div className="rt-envio-cab">
          <div>
            <div className="rt-envio-titulo">Texto real enviado à IA</div>
            <div className="texto-p reticencias">{origem} · versão {versao}</div>
          </div>
          {copias.length > 0 && (
            <select className="campo rt-sk-versao" aria-label="Versão usada neste vídeo" value={ativas[sel] || ""} onChange={ev => aoAtiva(ev.target.value)}>
              <option value="">Original</option>
              {copias.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          )}
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => aoCopiar(texto)}><Copy className="ico ico-p" />Copiar</button>
        </div>
        <pre className="rt-envio-texto">{texto}</pre>
        <div className="fila rt-sk-acoes">
          {copia && <button type="button" className="bt bt-pequeno" onClick={() => aoModo("comparar")}><GitCompare className="ico ico-p" />Comparar alterações</button>}
          <button type="button" className="bt bt-pequeno" onClick={aoCriar}><Copy className="ico ico-p" />Criar parecida a partir desta</button>
        </div>
        <p className="texto-p rt-sk-nota">{copia ? "A sua cópia é a que vale neste vídeo." : "Instrução original preservada. Para editar, crie uma cópia."}</p>
      </section>
    </>
  );
}

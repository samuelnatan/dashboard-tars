// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Layers, Pencil, X } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { removerInstrucao, removerPredefinicao, salvarInstrucao, salvarPredefinicao } from "./dados.js";
import { DoisToques, Entra, Opcao } from "./pecas.jsx";

export default function Predefinicoes({ i = 0, listas, projetos }) {
  const avisar = useAvisar();
  const { preds = [], ins = [] } = listas.dados || {};
  const [proj, setProj] = useState("");
  const [nomePred, setNomePred] = useState("");
  const [insNome, setInsNome] = useState("");
  const [insTexto, setInsTexto] = useState("");
  const [ocupado, setOcupado] = useState("");
  const nomeRef = useRef(null);
  const lista = Array.isArray(projetos) ? projetos : [];
  const projAtual = lista.some(p => p.nome === proj) ? proj : lista[0] ? lista[0].nome : "";

  async function fazer(qual, fn, ok) {
    setOcupado(qual);
    try { await fn(); avisar(ok); await listas.recarregar(); return true; }
    catch (e) { avisar(e.message || String(e), "erro"); return false; }
    finally { setOcupado(""); }
  }
  async function salvarPred() {
    const nome = nomePred.trim();
    if (!nome) { avisar("Dê um nome à predefinição.", "erro"); if (nomeRef.current) nomeRef.current.focus(); return; }
    const t = (lista.find(p => p.nome === projAtual) || {}).titulo || projAtual;
    if (await fazer("pred", () => salvarPredefinicao(projAtual, nome, t), "Predefinição salva.")) setNomePred("");
  }
  async function salvarIns() {
    if (await fazer("ins", () => salvarInstrucao(insNome, insTexto), "Instrução salva.")) { setInsNome(""); setInsTexto(""); }
  }

  return (
    <Entra i={i} className="cartao">
      <span className="rotulo">Predefinições e instruções</span>

      <Opcao ico={Layers} titulo="Predefinições" desc="Pontos de partida para os vídeos novos. As prontas vêm com o MOTOR MORPH; as suas dá para remover." data-fn="aj_predefinicoes"
        nota={
          <div className="aj-predef" role="list" aria-label="Predefinições">
            {preds.map((p, n) => (
              <Entra key={p.id} i={n} className="chip" role="listitem" title={p.descricao || undefined}>
                <Layers className="ico" aria-hidden="true" />{p.nome}
                {p.fixa ? <span className="aj-chip-nota">pronta</span> : (
                  <DoisToques mini rotulo={`Remover a predefinição ${p.nome}`} sim="Sim, remover"
                    aoConfirmar={() => fazer("x", () => removerPredefinicao(p.id), "Predefinição removida.")}>
                    <X className="ico" aria-hidden="true" />
                  </DoisToques>
                )}
              </Entra>
            ))}
            {!preds.length && <span className="texto-p">Nenhuma predefinição ainda. Salve um projeto que deu certo logo abaixo.</span>}
          </div>
        } />

      <Opcao ico={Layers} titulo="Salvar um projeto como predefinição" desc="Use um vídeo que deu certo como ponto de partida dos próximos." data-fn="aj_predefinicoes">
        {lista.length ? (
          <>
            <select className="campo aj-w-240" aria-label="Projeto" value={projAtual} onChange={e => setProj(e.target.value)}>
              {lista.map(p => <option key={p.nome} value={p.nome}>{p.titulo || p.nome}</option>)}
            </select>
            <input ref={nomeRef} className="campo aj-w-200" maxLength={60} placeholder="Nome da predefinição" aria-label="Nome da predefinição"
              value={nomePred} onChange={e => setNomePred(e.target.value)} />
            <button type="button" className="bt bt-pequeno" onClick={salvarPred} disabled={ocupado === "pred"}>Salvar</button>
          </>
        ) : (
          <span className="texto-p">{projetos === null ? "A lista de projetos ainda não chegou." : "Nenhum projeto ainda."}</span>
        )}
      </Opcao>

      <Opcao ico={Pencil} titulo="Instruções salvas" desc="Pedidos que você repete sempre. Escolha uma no roteiro em vez de escrever de novo." data-fn="aj_instrucoes"
        nota={
          <>
            <ul className="aj-lista">
              {ins.map((x, n) => (
                <Entra as="li" key={x.nome} i={n} className="aj-regra">
                  <div className="aj-regra-texto">
                    <strong>{x.nome}</strong>
                    <div className="aj-regra-meta" title={x.texto}>{x.texto}</div>
                  </div>
                  <div className="aj-regra-fim">
                    <DoisToques rotulo={`Remover a instrução ${x.nome}`} sim="Sim, remover"
                      aoConfirmar={() => fazer("x", () => removerInstrucao(x.nome), "Instrução removida.")}>Remover</DoisToques>
                  </div>
                </Entra>
              ))}
            </ul>
            {!ins.length && <p className="texto-p">Nenhuma instrução salva ainda.</p>}
            <div className="aj-instrucao-nova">
              <label className="aj-campo-rot">Nome
                <input className="campo" maxLength={60} placeholder="ex.: tom de conversa" value={insNome} onChange={e => setInsNome(e.target.value)} />
              </label>
              <label className="aj-campo-rot aj-campo-largo">Instrução (mesmo nome troca a antiga)
                <textarea className="campo" rows={3} maxLength={1000} placeholder="ex.: frases curtas, fala direto com a pessoa" value={insTexto} onChange={e => setInsTexto(e.target.value)} />
              </label>
              <button type="button" className="bt bt-pequeno" onClick={salvarIns} disabled={ocupado === "ins"}>Salvar a instrução</button>
            </div>
          </>
        } />
    </Entra>
  );
}

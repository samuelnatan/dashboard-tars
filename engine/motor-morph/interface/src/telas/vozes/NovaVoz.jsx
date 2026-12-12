// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Check, FileAudio, FolderOpen, Mic, Play, RefreshCw, Sparkles, Upload } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import BotaoOuvir from "./BotaoOuvir.jsx";
import { DESIGN, IDIOMAS, instrucaoDesign, useMovimento, virgula } from "./comum.js";
import { enviarRef, esperar, gerar, salvarClone, salvarDescrita, transcrever, urlJob } from "./dadosBiblioteca.js";

const FRASE = "Oi, eu sou a Motor MORPH!";
const MODOS = [["clonar", "Clonar uma voz", Mic], ["descrever", "Criar por descrição", Sparkles]];

export default function NovaVoz({ modoInicial, refInicial, v, mudar, som, aoFechar, aoSalva, aoArquivos, avisar, erroAviso }) {
  const m = useMovimento();
  const [modo, setModo] = useState(modoInicial === "descrever" ? "descrever" : "clonar");
  const [ref, setRef] = useState(refInicial || null);
  const [trans, setTrans] = useState("");
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [nome, setNome] = useState("");
  const [permissao, setPermissao] = useState(false);
  const [frase, setFrase] = useState(FRASE);
  const [fraseDesc, setFraseDesc] = useState(FRASE);
  const [ocupado, setOcupado] = useState("");
  const [jobDesc, setJobDesc] = useState(null);
  const [situacao, setSituacao] = useState(""); // andamento do teste da voz descrita (painel do motor)
  const [erroDesc, setErroDesc] = useState(""); // o último teste que não saiu fica escrito na janela, não só no aviso
  const [arrastando, setArrastando] = useState(false);
  const arquivo = useRef(null);
  const uma = useRef(false);

  const transcreverRef = async r => {
    setTranscrevendo(true);
    try { setTrans(await transcrever(r.id, v.idiomaVoz)); }
    catch (e) { avisar(`O Whisper não transcreveu: ${e.message}. Escreva o que é falado.`, "erro"); }
    finally { setTranscrevendo(false); }
  };
  // veio de Meus arquivos: transcreve uma vez só, como voz-arq-usar na tela atual
  useEffect(() => { if (refInicial && !uma.current) { uma.current = true; transcreverRef(refInicial); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async f => {
    if (!f) return;
    setOcupado("enviar");
    try { const r = await enviarRef(f); setRef(r); setTrans(""); transcreverRef(r); }
    catch (e) { erroAviso(e); }
    finally { setOcupado(""); }
  };
  const testarClone = async () => {
    setOcupado("testar");
    try {
      const r = await gerar({ modo: "clone", origem: "arquivo", referencia_id: ref.id, texto_referencia: trans.trim() || null, texto: frase.trim() || FRASE, idioma: "pt", ajustes: v.ajustes, pausas: null });
      avisar("Gerando o teste…");
      await esperar(r.id);
      som.tocar("teste:" + r.id, urlJob(r.id));
    } catch (e) { erroAviso(e); } finally { setOcupado(""); }
  };
  const descricao = instrucaoDesign(v);
  const ouvirDesc = async () => {
    if (!descricao) { avisar("Descreva a voz.", "erro"); return; }
    const dsc = descricao;
    setOcupado("ouvir");
    setErroDesc("");
    setSituacao("");
    try {
      const r = await gerar({ modo: "design", instrucao: dsc, texto: fraseDesc.trim() || FRASE, idioma: "pt", ajustes: v.ajustes, pausas: null });
      avisar("Gerando a voz descrita…");
      await esperar(r.id, setSituacao);
      setJobDesc({ id: r.id, descricao: dsc });
      som.tocar("teste:" + r.id, urlJob(r.id));
    } catch (e) { setErroDesc(e.message || String(e)); erroAviso(e); } finally { setOcupado(""); setSituacao(""); }
  };
  const salvar = async () => {
    setOcupado("salvar");
    try {
      if (modo === "clonar") {
        const r = await salvarClone({ ref_id: ref.id, nome, texto: trans, idioma: v.idiomaVoz });
        aoSalva({ origem: "biblioteca", id: r.voz.id, nome: r.voz.name, idioma: v.idiomaVoz });
      } else {
        const r = await salvarDescrita(jobDesc.id, jobDesc.descricao);
        aoSalva({ origem: "biblioteca", id: r.voz.id, nome: r.voz.name, idioma: "" });
      }
    } catch (e) { erroAviso(e); setOcupado(""); }
  };

  const pode = modo === "clonar" ? !!ref && permissao && !transcrevendo : !!jobDesc;
  // sem teste ainda, o botão principal faz o passo que falta (ouvir) em vez de ficar apagado sem dizer por quê (pedido de 10/12)
  const mudou = !!jobDesc && jobDesc.descricao !== descricao;
  const ouvirPrimeiro = modo === "descrever" && (!jobDesc || mudou);
  const esperandoPlaca = ocupado === "ouvir" && situacao === "aguardando a placa";
  const dica = modo === "clonar"
    ? (!ref ? "Escolha um áudio de 10 a 30 s." : !permissao ? "Confirme que pode usar esta voz." : transcrevendo ? "Esperando a transcrição…" : "Pronta para salvar.")
    : esperandoPlaca ? "Esperando a placa de vídeo: outra tarefa está usando (um vídeo em produção, por exemplo). O teste sai quando ela liberar."
      : ocupado === "ouvir" ? "Gerando a voz descrita na placa de vídeo…"
        : erroDesc ? `${erroDesc} Clique em ${ouvirPrimeiro ? "Ouvir a voz primeiro" : "Gerar outra"} para tentar de novo.`
          : mudou ? "A descrição mudou: ouça a voz nova antes de salvar (Ouvir a voz primeiro)."
          : jobDesc ? "Gostou? Salve na biblioteca. Não gostou? Mude a descrição e clique em Gerar outra."
            : "Para salvar, primeiro ouça a voz: clique em Ouvir a voz primeiro.";

  const pe = (
    <>
      <input ref={arquivo} type="file" accept="audio/*" hidden onChange={ev => { enviar(ev.target.files[0]); ev.target.value = ""; }} />
      <span className="texto-p vb-pe-dica" role="status">{dica}</span>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      {ouvirPrimeiro ? (
        <button type="button" className="bt bt-principal" disabled={ocupado === "ouvir"} onClick={ouvirDesc} data-fn="vz_descricao_passo_guiado">
          <Sparkles className="ico" aria-hidden="true" />{esperandoPlaca ? "Esperando a placa…" : ocupado === "ouvir" ? "Gerando na placa…" : "Ouvir a voz primeiro"}
        </button>
      ) : (
        <button type="button" className="bt bt-principal" disabled={!pode || ocupado === "salvar" || ocupado === "ouvir"} onClick={salvar}>
          <Check className="ico" aria-hidden="true" />{ocupado === "salvar" ? "Salvando…" : "Salvar na biblioteca"}
        </button>
      )}
    </>
  );

  return (
    <Janela titulo={modo === "clonar" ? "Clonar uma voz" : "Criar voz por descrição"} aoFechar={aoFechar} pe={pe}>
      <div className="pilha">
        <div className="segmentos seg-pilula" role="group" aria-label="Como criar a voz">
          {MODOS.map(([k, t, Icone]) => (
            <button key={k} type="button" className={modo === k ? "ativo" : ""} aria-pressed={modo === k} onClick={() => setModo(k)}>
              {modo === k && <motion.span layoutId="vb-modo" className="pilula" transition={m.pilula} aria-hidden="true" />}
              <span className="seg-texto vb-seg-ico"><Icone className="ico ico-p" aria-hidden="true" />{t}</span>
            </button>
          ))}
        </div>

        {modo === "clonar" ? (
          <div className="pilha" data-fn="vz_clonar">
            <p className="texto-2">Envie de 10 a 30 segundos de fala limpa, sem música. O motor de voz do MOTOR MORPH aprende o timbre na sua placa.</p>
            {!ref ? (
              <div className={arrastando ? "vb-soltar arrastando" : "vb-soltar"} onDragOver={ev => { ev.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
                onDrop={ev => { ev.preventDefault(); setArrastando(false); enviar(ev.dataTransfer.files[0]); }}>
                <div className="vazio-ico" aria-hidden="true"><Upload className="ico" /></div>
                <strong role="status">{ocupado === "enviar" ? "Enviando o áudio…" : "Solte o áudio aqui"}</strong>
                <span className="texto-p">fala limpa, sem música · WAV, FLAC ou OGG · de 10 a 30 s</span>
                <div className="fila vb-centro">
                  <button type="button" className="bt bt-pequeno" disabled={ocupado === "enviar"} onClick={() => arquivo.current && arquivo.current.click()}>Escolher arquivo</button>
                  <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Mic className="ico ico-p" aria-hidden="true" />Gravar agora <span className="selo selo-breve">em breve</span></button>
                  <button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoArquivos}><FolderOpen className="ico ico-p" aria-hidden="true" />Meus arquivos</button>
                </div>
              </div>
            ) : (
              <div className="vb-arq-escolhido">
                <span className="vb-arq-ico" aria-hidden="true"><FileAudio className="ico" /></span>
                <div className="linha-texto">
                  <p className="linha-titulo">{ref.nome_original}</p>
                  <p className="linha-meta">{virgula(ref.duracao_s)} s de fala</p>
                </div>
                <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => { setRef(null); setTrans(""); }}>Trocar</button>
              </div>
            )}
            {ref && (
              <div className="pilha vb-junto">
                <div className="vb-rot-linha">
                  <label className="vb-campo-rot" htmlFor="vb-trans">O que é dito no áudio</label>
                  <button type="button" className="bt bt-fantasma bt-pequeno" disabled={transcrevendo} onClick={() => transcreverRef(ref)}>
                    <RefreshCw className="ico ico-p" aria-hidden="true" />{transcrevendo ? "Transcrevendo…" : "transcrever de novo"}
                  </button>
                </div>
                <textarea className="campo" id="vb-trans" rows={3} value={trans} onChange={ev => setTrans(ev.target.value)} placeholder={transcrevendo ? "o Whisper está ouvindo…" : "o que é dito no áudio"} />
                <span className="texto-p" role="status">{transcrevendo ? "O Whisper está ouvindo o áudio na placa de vídeo…" : "O Whisper transcreve sozinho · dá para corrigir. A voz sai melhor quando o texto bate com o áudio."}</span>
              </div>
            )}
            <div className="vb-duas">
              <div>
                <label className="vb-campo-rot" htmlFor="vb-nome">Nome da voz</label>
                <input className="campo" id="vb-nome" maxLength={60} placeholder="Minha voz 2" value={nome} onChange={ev => setNome(ev.target.value)} />
              </div>
              <div>
                <label className="vb-campo-rot" htmlFor="vb-idioma-voz" title="O idioma falado no áudio: o Whisper transcreve nele e a voz fica guardada com ele">Idioma da voz</label>
                <select className="campo" id="vb-idioma-voz" value={v.idiomaVoz} onChange={ev => mudar("idiomaVoz", ev.target.value)} data-fn="vz_tres_escolhas_do_motor">
                  {IDIOMAS.slice(1).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="vb-campo-rot" htmlFor="vb-frase-clone">Frase de teste</label>
              <div className="vb-fila-teste">
                <input className="campo" id="vb-frase-clone" value={frase} onChange={ev => setFrase(ev.target.value)} />
                <button type="button" className="bt bt-pequeno" disabled={!ref || ocupado === "testar"} onClick={testarClone} title="Gera a frase com esta voz na placa de vídeo e toca">
                  <Play className="ico ico-p" aria-hidden="true" />{ocupado === "testar" ? "Gerando na placa…" : "Testar a voz"}
                </button>
              </div>
            </div>
            <label className="vb-confirma">
              <input type="checkbox" checked={permissao} onChange={ev => setPermissao(ev.target.checked)} />
              <span>Esta voz é minha ou tenho permissão do dono para usar.</span>
            </label>
            <p className="texto-p">Não tem um áudio? <button type="button" className="vb-lnk" onClick={() => setModo("descrever")}>Ou criar por descrição</button></p>
          </div>
        ) : (
          <div className="pilha" data-fn="vz_criar_descricao">
            <p className="texto-2">Diga como a voz deve soar. O motor de voz do MOTOR MORPH cria uma voz nova, você ouve e salva.</p>
            <span className="rotulo">Atributos</span>
            {DESIGN.map(([k, n, ops]) => (
              <div className="vb-atributo" key={k}>
                <label htmlFor={"vb-d-" + k}>{n}</label>
                <select className="campo" id={"vb-d-" + k} value={(v.design || {})[k] || ""} onChange={ev => mudar("design", { ...(v.design || {}), [k]: ev.target.value })}>
                  {ops.map(([o, r]) => <option key={o} value={o}>{r}</option>)}
                </select>
              </div>
            ))}
            <div>
              <label className="vb-campo-rot" htmlFor="vb-desc">Descrição extra</label>
              <textarea className="campo" id="vb-desc" rows={3} value={v.instrucao || ""} onChange={ev => mudar("instrucao", ev.target.value)} placeholder="voz feminina, adulta, calma, com sorriso na fala" />
            </div>
            <p className="texto-p">Vai para o motor: {descricao || "nada ainda"}</p>
            <div>
              <label className="vb-campo-rot" htmlFor="vb-frase-desc">Frase de teste</label>
              <div className="vb-fila-teste">
                <input className="campo" id="vb-frase-desc" value={fraseDesc} onChange={ev => setFraseDesc(ev.target.value)} />
                <button type="button" className="bt bt-pequeno" disabled={!!ocupado} onClick={ouvirDesc} title="Gera a voz descrita na placa de vídeo e toca">
                  <Sparkles className="ico ico-p" aria-hidden="true" />{esperandoPlaca ? "Esperando a placa…" : ocupado === "ouvir" ? "Gerando na placa…" : jobDesc ? "Gerar outra" : "Ouvir"}
                </button>
              </div>
              {jobDesc && (
                <BotaoOuvir className="vb-ouvir-solta" tocando={som.chave === "teste:" + jobDesc.id} aoClicar={() => som.tocar("teste:" + jobDesc.id, urlJob(jobDesc.id))} rotulo="Ouvir a voz descrita de novo" />
              )}
            </div>
          </div>
        )}
      </div>
    </Janela>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { AlertTriangle, Check, ListVideo, Settings } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U, useProjeto } from "../../projeto.js";
import { fmt, seg } from "./comum.js";
import { AVISO_MOTOR, avisoNavegador, carregarEleven, carregarGemini, carregarGoogle, carregarVozes, importarAudio, mudarMotor, narrar, previa, situacao, usarEleven, usarGemini, usarGoogle, usarNuvem, usarVoz } from "./dadosVoz.js";
import VozQuem from "./VozQuem.jsx";
import { ListaBiblioteca, ListaEleven, ListaGemini, ListaGoogle } from "./VozLista.jsx";
import AvisoGemini from "../conexoes/AvisoGemini.jsx";
import AvisoGoogle from "../conexoes/AvisoGoogle.jsx";
import VozNarrar from "./VozNarrar.jsx";
import VozMixagem from "./VozMixagem.jsx";
import VozImportar from "./VozImportar.jsx";
import "../../estilo/projeto-voz.css";

// para onde vai o texto e quem cobra (a Fish tem modelo grátis; ElevenLabs e Google cobram na conta da pessoa)
const NUVEM = {
  fish: ["à Fish Audio", "o custo depende do modelo escolhido em Conexões; o modelo grátis não cobra"],
  elevenlabs: ["à ElevenLabs", "cobrança na sua conta"],
  google_tts: ["ao Google", "cobrança na sua conta"],
  gemini_tts: ["ao Google (Gemini)", "grátis; no plano grátis o Google usa o texto"],
};

// etapa 7 do vídeo longo: quem narra e narrar o roteiro aprovado (mesmas rotas da tela atual)
export default function Voz({ params, fila, config, ir }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const avisar = useAvisar();
  const padrao = ((config && config.dados) || {}).voz_motor || "vozlab";
  const [bib, setBib] = useState(null);
  const [eleven, setEleven] = useState(null);
  const [google, setGoogle] = useState(null);
  const [gemini, setGemini] = useState(null);
  const [vendo, setVendo] = useState("");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [pergunta, setPergunta] = useState(null);
  const [importar, setImportar] = useState(false);
  const [tocando, setTocando] = useState("");
  const audio = useRef(null);

  const lerVozes = useCallback(() => { setBib(null); carregarVozes().then(setBib); }, []);
  useEffect(() => { lerVozes(); }, [lerVozes]);

  const s = p ? situacao(p, bib, padrao) : null;
  const motorTela = vendo || (s ? s.motor : "");
  const mostraEleven = motorTela === "elevenlabs", temP = !!p;
  useEffect(() => {
    if (!temP || !mostraEleven || eleven) return undefined;
    let vivo = true;
    carregarEleven().then(r => { if (vivo) setEleven(r || {}); }).catch(er => { if (vivo) setEleven({ erro: er.message || String(er) }); });
    return () => { vivo = false; };
  }, [temP, mostraEleven, eleven]);
  const mostraGoogle = motorTela === "google_tts";
  useEffect(() => {
    if (!temP || !mostraGoogle || google) return undefined;
    let vivo = true;
    carregarGoogle().then(r => { if (vivo) setGoogle(r || {}); }).catch(er => { if (vivo) setGoogle({ erro: er.message || String(er) }); });
    return () => { vivo = false; };
  }, [temP, mostraGoogle, google]);
  const mostraGemini = motorTela === "gemini_tts";
  useEffect(() => {
    if (!temP || !mostraGemini || gemini) return undefined;
    let vivo = true;
    carregarGemini().then(r => { if (vivo) setGemini(r || {}); }).catch(er => { if (vivo) setGemini({ erro: er.message || String(er) }); });
    return () => { vivo = false; };
  }, [temP, mostraGemini, gemini]);

  const lerFila = () => { if (fila && fila.recarregar) fila.recarregar(); };
  const executar = async (nome, fn) => {
    setOcupado(nome);
    try { await fn(); } catch (er) { avisar(er.message || String(er), "erro"); } finally { setOcupado(""); }
  };
  const ouvir = url => {
    const a = audio.current;
    if (!a) return;
    if (tocando === url && !a.paused) { a.pause(); setTocando(""); return; }
    a.src = url; setTocando(url);
    a.play().catch(() => { setTocando(""); avisar("Não consegui tocar esta voz.", "erro"); });
  };

  if (!p) {
    return erro ? (
      <div className="cartao voz-carga" role="alert">
        <p className="fila"><AlertTriangle className="ico ico-p" />Não consegui abrir o projeto: {erro}</p>
        <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
      </div>
    ) : <p className="texto-p voz-carga" role="status">Abrindo o projeto…</p>;
  }

  const e = s.e;
  const usarBib = v => executar("voz:" + v.id, async () => { await usarVoz(id, e, v); avisar(`${v.name} vai narrar.`); setVendo(""); await recarregar(); });
  const usarEl = v => executar("el:" + v.id, async () => { await usarEleven(id, v.id, v.nome); avisar(`${v.nome} (ElevenLabs) vai narrar.`); setVendo(""); await recarregar(); });
  const usarGo = v => executar("go:" + v.id, async () => { await usarGoogle(id, v.id, v.nome); avisar(`${v.nome} (Google) vai narrar.`); setVendo(""); await recarregar(); });
  const usarGe = v => executar("ge:" + v.id, async () => { await usarGemini(id, v.id); avisar(`${v.nome} (Gemini) vai narrar.`); setVendo(""); await recarregar(); });
  const escolherMotor = m => {
    // ElevenLabs ou Google sem voz escolhida: mostra a lista antes de gravar; o projeto só muda quando uma voz é escolhida
    if (m === "elevenlabs" && !(e.voz_eleven || {}).id) { setVendo("elevenlabs"); setEleven(null); return; }
    if (m === "google_tts" && !(e.voz_google || {}).id) { setVendo("google_tts"); setGoogle(null); return; }
    if (m === "gemini_tts" && !(e.voz_gemini || {}).id) { setVendo("gemini_tts"); setGemini(null); return; }
    executar("motor", async () => { await mudarMotor(id, m); setVendo(""); avisar(AVISO_MOTOR[m]); await recarregar(); });
  };
  const pedirNuvem = () => setPergunta({
    titulo: "Usar a voz da nuvem (Edge TTS)?", sim: "Sim, usar a voz da nuvem",
    textos: ["O texto do roteiro é enviado a um serviço da Microsoft pela internet. É uma voz pronta (não é a sua voz clonada) e a qualidade é menor que a do motor da placa."],
    acao: async () => { await usarNuvem(id); avisar("A voz da nuvem vai narrar."); setVendo(""); await recarregar(); }
  });
  // voz por API ou da nuvem: a confirmação diz para onde vai o texto (e quem cobra), não "usa a placa de vídeo"
  const nuvem = NUVEM[s.motor];
  const pedirNarrar = () => {
    const auto = !!p.automatico, rotulo = p.voz ? "Narrar de novo" : "Narrar o roteiro";
    const uso = s.motor === "edge" ? "Manda o texto do roteiro pela internet para a voz da nuvem (Edge TTS)"
      : nuvem ? `Manda cerca de ${fmt(s.rt.length)} caracteres pela internet ${nuvem[0]} (${nuvem[1]})` : "";
    setPergunta({
      titulo: rotulo, sim: p.voz ? "Sim, narrar de novo" : "Sim, narrar",
      textos: [p.voz && p.voz.provedor === "importado" && "Isto troca a narração importada pela voz escolhida.",
        `${rotulo}${auto ? " e seguir até o vídeo pronto" : ""}? ${uso ? uso + (auto ? "; depois a placa de vídeo segue até o fim da produção" : "")
          : `Usa a placa de vídeo${auto ? " até o fim da produção" : " por alguns minutos"}`}.${auto ? avisoNavegador(p) : ""}`].filter(Boolean),
      acao: async () => {
        const atual = (await recarregar()) || p;
        const a = await narrar(id, atual, padrao);
        avisar(a ? "A narração entrou na fila; o vídeo segue sozinho até o fim." : "A narração entrou na fila.");
        lerFila(); await recarregar();
      }
    });
  };
  const pedirPrevia = () => setPergunta({
    titulo: "Gerar a prévia de 10 s", sim: "Sim, gerar a prévia",
    textos: ["Gerar a prévia? Faz o bloco 1 (cerca de 1 min de fala) e para para você ver os primeiros 10 s. "
      + (nuvem ? `A voz vai pela internet ${nuvem[0]} (${nuvem[1]}); o resto usa a placa de vídeo e a IA.`
        : s.motor === "edge" ? "A voz vai pela internet (Edge TTS); o resto usa a placa de vídeo e a IA." : "Usa a placa de vídeo e a IA.") + avisoNavegador(p)],
    acao: async () => {
      const atual = (await recarregar()) || p;
      await previa(id, atual, padrao);
      avisar("Gerando a prévia: o bloco 1 para pronto para você ver.");
      lerFila(); ir("/p/" + U(id) + "/previa");
    }
  });
  const confirmar = () => executar("pergunta", async () => { await pergunta.acao(); setPergunta(null); });
  const enviarAudio = f => executar("importar", async () => {
    await importarAudio(id, f);
    setImportar(false); avisar("Narração importada: entrou na fila."); lerFila(); await recarregar();
  });

  return (
    <Projeto p={p} id={id} etapa="voz" recarregar={recarregar}>
      <div className="voz-tela">
        {erro && (
          <div className="proj-aviso erro voz-carga" role="alert">
            <AlertTriangle className="ico ico-p" /><p>Não consegui atualizar o projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
          </div>
        )}
        <div className="topo-selos voz-selos">
          {p.voz ? <span className="selo selo-ok"><Check className="ico" />Narração pronta</span> : <span className="selo selo-breve">Ainda sem narração</span>}
          {p.voz && <span className="selo">{seg(p.voz.duracao)} de narração{s.rt ? ` · ${fmt(s.rt.length)} caracteres` : ""}</span>}
          {p.voz && <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(id) + "/linha")}><ListVideo className="ico ico-p" />Abrir a linha do tempo</a>}
        </div>

        <div className="audio-grade">
          <VozQuem motorTela={motorTela} aoMotor={escolherMotor} ocupado={ocupado} edge={s.edge} aoNuvem={pedirNuvem}
            podeImportar={s.podeImportar} motivo={s.motivo} aoImportar={() => setImportar(true)}>
            {mostraEleven
              ? <ListaEleven e={e} eleven={eleven} aoRecarregar={() => setEleven(null)} tocando={tocando} aoOuvir={ouvir} ocupado={ocupado} aoUsar={usarEl} />
              : mostraGoogle ? <><AvisoGoogle /><ListaGoogle e={e} google={google} aoRecarregar={() => setGoogle(null)} ocupado={ocupado} aoUsar={usarGo} /></>
              : mostraGemini ? <><AvisoGemini /><ListaGemini e={e} gemini={gemini} aoRecarregar={() => setGemini(null)} ocupado={ocupado} aoUsar={usarGe} /></>
              : <ListaBiblioteca e={e} bib={bib} busca={busca} aoBusca={setBusca} aoRecarregar={lerVozes} tocando={tocando} aoOuvir={ouvir} ocupado={ocupado} aoUsar={usarBib} />}
          </VozQuem>
          <div className="pilha">
            <VozNarrar p={p} id={id} s={s} ocupado={ocupado} aoPrevia={pedirPrevia} aoNarrar={pedirNarrar} />
            <VozMixagem p={p} />
          </div>
        </div>

        <footer className="rodape-tela">
          <span className="texto-p">As vozes por API usam as chaves que você configurou.</span>
          <a href={hrefDe("/conexoes")}><Settings className="ico ico-p" />Configurar APIs</a>
        </footer>
        <audio ref={audio} hidden onEnded={() => setTocando("")} />
      </div>

      <AnimatePresence>
        {pergunta && (
          <Janela key="pergunta" titulo={pergunta.titulo} aoFechar={() => { if (!ocupado) setPergunta(null); }} pe={<>
            <button type="button" className="bt bt-fantasma" onClick={() => setPergunta(null)} disabled={!!ocupado}>Não</button>
            <button type="button" className="bt bt-principal" onClick={confirmar} disabled={!!ocupado}>{ocupado === "pergunta" ? "Um momento…" : pergunta.sim}</button>
          </>}>
            {pergunta.textos.map((t, i) => <p key={i} className="voz-nota">{t}</p>)}
          </Janela>
        )}
        {importar && <VozImportar key="importar" ocupado={ocupado === "importar"} aoFechar={() => { if (ocupado !== "importar") setImportar(false); }} aoEnviar={enviarAudio} />}
      </AnimatePresence>
    </Projeto>
  );
}

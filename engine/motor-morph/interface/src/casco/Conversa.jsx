// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Eye, Sparkles, X } from "lucide-react";
import { useFora } from "../dados.js";
import { hrefDe } from "../rota.js";
import { useAvisar } from "./avisos.jsx";
import BotaoConversa from "./conversa/BotaoConversa.jsx";
import CampoConversa from "./conversa/CampoConversa.jsx";
import Mensagens from "./conversa/Mensagens.jsx";
import { useConversa } from "./conversa/useConversa.js";
import { AVATAR, alvoDoCaminho, ordenarProjetos, projetoDoAlvo, urlDoAlvo } from "./conversa/dados.js";
import "../estilo/conversa-nova.css";

// a aba Conversa e a tela de edição do vídeo (/p/<id>/conversa e /linha) já têm a conversa na tela: ali o botão flutuante sai
export const naAbaConversa = caminho => /^\/p\/[^/?]+\/(conversa|linha)(\/|$|\?)/.test(caminho || "");

// conversa com a Motor MORPH: do projeto (/api/chat/<id>) ou da área do Mímico (/api/chat-area/mimico), como app.js
export default function Conversa({ caminho, fila, config, ir }) {
  const avisar = useAvisar();
  const [aberta, setAberta] = useState(false);
  const [novidade, setNovidade] = useState(false);
  const [alvo, setAlvo] = useState(() => alvoDoCaminho(caminho));
  const botaoRef = useRef(null), campoRef = useRef(null);
  const url = urlDoAlvo(alvo), projeto = projetoDoAlvo(alvo);
  const abertaRef = useRef(aberta);
  useEffect(() => { abertaRef.current = aberta; }, [aberta]);
  const escondido = naAbaConversa(caminho), escondidoRef = useRef(escondido);
  escondidoRef.current = escondido;
  // resposta que chega com a aba Conversa aberta já foi vista lá: sem pontinho de novidade
  const C = useConversa(url, { ativa: aberta, avisar, aoResposta: () => { if (!abertaRef.current && !escondidoRef.current) setNovidade(true); } });
  const { msgs, base, carregando, erroCarga, pensando, erroEnvio, texto, setTexto, anexo, setAnexo, carregar, enviar } = C;

  // versão sem a área: o endereço dela mostra a vitrine, então a conversa da área não abre (e passar por lá não apaga o vídeo escolhido)
  const semMimico = useFora().includes("mimico");
  useEffect(() => { const a = alvoDoCaminho(caminho); if (a && !(semMimico && a === "a:mimico")) setAlvo(a); }, [caminho, semMimico]);
  useEffect(() => { if (semMimico && alvo === "a:mimico") setAlvo(""); }, [semMimico, alvo]);
  useEffect(() => { document.body.classList.toggle("conversa-aberta", aberta && !escondido); }, [aberta, escondido]);
  useEffect(() => () => document.body.classList.remove("conversa-aberta"), []);
  // na aba Conversa a gaveta fecha e, ao voltar, relê (a aba pode ter conversado no mesmo vídeo)
  useEffect(() => { if (escondido) { setAberta(false); C.esquecer(); } }, [escondido]);

  const abrir = (sim, focar) => {
    setAberta(sim);
    if (sim) {
      setNovidade(false);
      if (focar) setTimeout(() => { if (campoRef.current) campoRef.current.focus(); }, 30);
    } else if (focar && botaoRef.current) botaoRef.current.focus();
  };

  useEffect(() => {
    if (!aberta) return undefined;
    // Esc numa janela aberta por cima fecha só a janela
    const tecla = ev => {
      if (ev.key !== "Escape" || document.querySelector(".janela-fundo")) return;
      setAberta(false);
      if (botaoRef.current) botaoRef.current.focus();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [aberta]);

  const listaFila = fila && fila.dados ? fila.dados.projetos : null;
  const projetos = useMemo(() => ordenarProjetos(listaFila), [listaFila]);
  const noMimico = !semMimico && (alvo === "a:mimico" || /^\/mimico(\/|$)/.test(caminho || ""));
  const selo = config && config.dados && config.dados.inteligencia && config.dados.inteligencia.selo;
  const cerebro = selo ? selo.curto : config && config.erro ? "IA indisponível" : "…";

  if (escondido) return null;
  return (
    <>
      <BotaoConversa aberta={aberta} projeto={!!projeto} novidade={novidade} aoAlternar={() => abrir(!aberta, true)} botaoRef={botaoRef} />
      <aside className="conversa-gaveta" id="conversa-gaveta" role="dialog" aria-modal="false" aria-labelledby="conversa-nome"
        aria-hidden={!aberta} inert={!aberta}>
        <header className="conversa-cab">
          <div className="conversa-cab-linha">
            <span className="conversa-avatar">
              <img src={AVATAR} alt="MOTOR MORPH" />
              <span className={pensando ? "ponto lilas" : "ponto"} />
            </span>
            <div className="conversa-titulo">
              <strong id="conversa-nome">Motor MORPH <span>· conversa com você</span></strong>
              <label className="conversa-escolha">
                <span className="cv-sr">Conversa sobre</span>
                <select value={alvo} onChange={ev => setAlvo(ev.target.value)} disabled={pensando}>
                  <option value="">Escolha um vídeo…</option>
                  {projeto && !projetos.some(p => p.nome === projeto) && <option value={alvo}>{projeto}</option>}
                  {noMimico && <option value="a:mimico">Mímico (conversa da área)</option>}
                  {projetos.map(p => <option key={p.nome} value={"p:" + p.nome}>{p.titulo || p.nome}</option>)}
                </select>
              </label>
            </div>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Fechar a conversa" title="Fechar a conversa"
              onClick={() => abrir(false, true)}>
              <X className="ico" />
            </button>
          </div>
          <div className="conversa-cab-linha">
            <a className="chip" href={hrefDe("/inteligencia")} title={selo && selo.detalhe ? selo.detalhe : "Trocar a IA de texto"}>
              <Sparkles className="ico" />IA de texto: <strong>{cerebro}</strong><ChevronDown className="ico seta" />
            </a>
            <span className="conversa-contexto"><Eye className="ico ico-p" /><span>Nada roda sem o seu clique</span></span>
          </div>
        </header>

        <Mensagens semAlvo={!alvo} filaCarregando={!!fila && !fila.dados && !fila.erro} temProjetos={projetos.length > 0}
          erroFila={fila && fila.erro} aoTentarFila={() => fila && fila.recarregar && fila.recarregar()}
          msgs={msgs} base={base} carregando={carregando} erroCarga={erroCarga} aoTentar={carregar}
          pensando={pensando} erroEnvio={erroEnvio} projeto={projeto} ir={ir}
          aoTirarAcoes={C.tirarAcoes}
          aoProduziu={() => fila && fila.recarregar && fila.recarregar()} />

        <CampoConversa texto={texto} setTexto={setTexto} anexo={anexo} setAnexo={setAnexo} aoEnviar={enviar}
          pensando={pensando} desligado={!alvo} comPedidos={!!projeto} mimico={alvo === "a:mimico"} campoRef={campoRef} />
      </aside>
    </>
  );
}

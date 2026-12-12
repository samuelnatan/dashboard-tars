// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef } from "react";
import { ChevronDown, Eye, Sparkles } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U, useProjeto } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Projeto from "../../casco/Projeto.jsx";
import CampoConversa from "../../casco/conversa/CampoConversa.jsx";
import Mensagens from "../../casco/conversa/Mensagens.jsx";
import { useConversa } from "../../casco/conversa/useConversa.js";
import "../../estilo/conversa-nova.css";

// o chat da Motor MORPH preso a um vídeo: tela inteira na aba Conversa e coluna da esquerda na tela de edição
export function PainelConversa({ id, config, ir, aoProduziu, lado, ...resto }) {
  const avisar = useAvisar();
  const C = useConversa("/api/chat/" + U(id), { ativa: true, avisar });
  const campoRef = useRef(null);
  const selo = config && config.dados && config.dados.inteligencia && config.dados.inteligencia.selo;
  const cerebro = selo ? selo.curto : config && config.erro ? "IA indisponível" : "…";
  return (
    <section className={"cartao cv-aba" + (lado ? " cv-lado" : "")} aria-label="Conversa sobre este vídeo" {...resto}>
      <header className="cv-aba-cab">
        {lado ? <strong className="cv-lado-titulo">Motor MORPH · sobre este vídeo</strong> : null}
        <p className="texto-p">{lado ? "Peça mudanças aqui enquanto vê o vídeo; para mudar uma cena só, clique nela na linha do tempo."
          : <>Tudo o que você escrever aqui é sobre <strong>este vídeo</strong>: a Motor MORPH lê o roteiro, as cenas e o estado da produção dele,
            responde e sugere o próximo passo. Nada roda sem o seu clique.</>}</p>
        <div className="conversa-cab-linha">
          <a className="chip" href={hrefDe("/inteligencia")} title={selo && selo.detalhe ? selo.detalhe : "Trocar a IA de texto"}>
            <Sparkles className="ico" />IA de texto: <strong>{cerebro}</strong><ChevronDown className="ico seta" />
          </a>
          {!lado && <span className="conversa-contexto"><Eye className="ico ico-p" /><span>Nada roda sem o seu clique</span></span>}
        </div>
      </header>
      <Mensagens semAlvo={false} msgs={C.msgs} base={C.base} carregando={C.carregando} erroCarga={C.erroCarga} aoTentar={C.carregar}
        pensando={C.pensando} erroEnvio={C.erroEnvio} projeto={id} ir={ir} aoTirarAcoes={C.tirarAcoes} aoProduziu={aoProduziu} />
      <CampoConversa texto={C.texto} setTexto={C.setTexto} anexo={C.anexo} setAnexo={C.setAnexo} aoEnviar={C.enviar}
        pensando={C.pensando} desligado={false} comPedidos mimico={false} campoRef={campoRef} />
    </section>
  );
}

// aba Conversa do vídeo (/p/:id/conversa): o mesmo chat da Pandorinha, preso a este projeto e numa tela inteira
export default function ConversaProjeto({ params, fila, config, ir }) {
  const id = params.id;
  const { p, erro, recarregar } = useProjeto(id);
  const produziu = () => { recarregar(); if (fila && fila.recarregar) fila.recarregar(); };

  if (!p) {
    return (
      <div className="novo-col proj-col">
        {erro ? (
          <div className="proj-aviso erro proj-erro" role="alert">
            <p>Não consegui abrir o projeto: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
          </div>
        ) : <p className="texto-p" role="status">Abrindo o projeto…</p>}
      </div>
    );
  }
  return (
    <Projeto p={p} id={id} etapa="conversa" recarregar={recarregar}>
      <PainelConversa data-fn="pr_aba_conversa" id={id} config={config} ir={ir} aoProduziu={produziu} />
    </Projeto>
  );
}

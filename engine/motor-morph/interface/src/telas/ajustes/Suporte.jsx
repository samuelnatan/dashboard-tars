// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Copy, LifeBuoy } from "lucide-react";
import { api } from "../../api.js";
import { useAvisar } from "../../casco/avisos.jsx";
import CampoConversa from "../../casco/conversa/CampoConversa.jsx";
import Mensagens from "../../casco/conversa/Mensagens.jsx";
import { useConversa } from "../../casco/conversa/useConversa.js";
import { Cab, Entra, Opcao } from "./pecas.jsx";
import "../../estilo/conversa-nova.css";

// chat de suporte (guia em guias/suporte/agente-suporte.md): olha o PC e explica simples; sem IA, o servidor responde sozinho
export function ChatSuporte({ ir }) {
  const avisar = useAvisar();
  const C = useConversa("/api/chat-area/suporte", { ativa: true, avisar });
  const campoRef = useRef(null);
  const [relatorio, setRelatorio] = useState("");
  // o relatório não usa IA: funciona mesmo quando nenhuma IA responde
  const copiar = async () => {
    try {
      const { texto } = await api("/api/suporte/relatorio");
      setRelatorio(texto);
      await navigator.clipboard.writeText(texto);
      avisar("Relatório copiado. Cole na comunidade e confira que não há senha nem chave nele.");
    } catch (e) { avisar("Não deu para copiar sozinho: " + (e.message || e) + ". Copie o texto da caixa abaixo.", "erro"); }
  };
  return (
    <section className="cartao cv-aba" aria-label="Chat de suporte do MOTOR MORPH" data-fn="suporte_chat_ajudante">
      <header className="cv-aba-cab">
        <strong>Chat de suporte do MOTOR MORPH</strong>
        <p className="texto-p">Conte o que aconteceu. Eu olho o seu PC e explico bem simples.</p>
        <div className="conversa-cab-linha">
          <button type="button" className="bt bt-pequeno" onClick={copiar} data-fn="suporte_copiar_relatorio"><Copy className="ico ico-p" aria-hidden="true" />Copiar relatório</button>
        </div>
        <p className="texto-p">O relatório não usa IA. Ele leva os títulos dos seus últimos vídeos: confira antes de colar.</p>
        {relatorio && <textarea className="campo" readOnly rows={3} style={{ maxHeight: "7rem" }} value={relatorio} aria-label="Relatório do MOTOR MORPH" onFocus={e => e.target.select()} />}
      </header>
      <Mensagens semAlvo={false} msgs={C.msgs} base={C.base} carregando={C.carregando} erroCarga={C.erroCarga} aoTentar={C.carregar}
        pensando={C.pensando} erroEnvio={C.erroEnvio} projeto={null} ir={ir} aoTirarAcoes={C.tirarAcoes} aoProduziu={() => {}} />
      <CampoConversa texto={C.texto} setTexto={C.setTexto} anexo={C.anexo} setAnexo={C.setAnexo} aoEnviar={C.enviar}
        pensando={C.pensando} desligado={false} comPedidos={false} mimico={false} campoRef={campoRef} />
    </section>
  );
}

export default function Suporte({ ir }) {
  return (
    <>
      <Cab id="aj-t-suporte" titulo="Suporte" />
      <Entra i={0}><ChatSuporte ir={ir} /></Entra>
      <Entra i={1} className="cartao">
        <Opcao ico={LifeBuoy} titulo="Canal de suporte" breve data-fn="aj_suporte"
          desc="Aqui vai ficar o canal para tirar dúvidas e pedir ajuda com o MOTOR MORPH. Ainda não existe: o endereço entra quando o canal for criado.">
          <button type="button" className="bt bt-pequeno" disabled>Pedir ajuda</button>
        </Opcao>
      </Entra>
    </>
  );
}

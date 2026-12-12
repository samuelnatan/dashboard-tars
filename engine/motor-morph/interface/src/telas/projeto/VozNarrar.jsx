// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ArrowRight, Mic } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { frase, seg } from "./comum.js";
import { PROVEDOR } from "./dadosVoz.js";

// cartão da narração: o que já saiu, com quem vai narrar e os botões que usam a placa de vídeo
export default function VozNarrar({ p, id, s, ocupado, aoPrevia, aoNarrar }) {
  const animado = !!(p.entrada || {}).animado;  // vídeo 100% animado: feito inteiro, sem a prévia de 10 s
  const tituloPrevia = s.pode && !p.voz ? "Faz o bloco 1 (cerca de 1 min) e para: você vê os primeiros 10 s antes de montar o resto"
    : p.voz ? "Já narrado inteiro: a prévia é antes de narrar" : s.motivo;
  return (
    <section className="cartao voz-narrar" aria-labelledby="voz-narrar-titulo">
      <div className="cartao-cab">
        <h2 className="titulo-secao" id="voz-narrar-titulo">Narração</h2>
        <span className="faixa-ico voz-ico-mic" aria-hidden="true"><Mic className="ico ico-p" /></span>
      </div>

      {p.voz && (
        <div className="voz-pronta">
          <p><strong>Narração pronta</strong> · {PROVEDOR[p.voz.provedor] || p.voz.provedor || ""} · {seg(p.voz.duracao)} de áudio</p>
          <a className="bt bt-principal bt-pequeno" href={hrefDe("/p/" + U(id) + "/producao")}>Seguir para a produção<ArrowRight className="ico ico-p" /></a>
        </div>
      )}

      <p className="voz-status" role="status" aria-live="polite">
        {s.rodando ? <><strong>{frase(p)}</strong> · esta tela atualiza sozinha</>
          : s.nome ? <><strong>Narrar com {s.nome}</strong>{s.resumo}</> : "Escolha uma voz acima."}
      </p>

      {s.persona && (
        <div className="voz-aviso" data-fn="nv_voz_persona_sotaque">
          <p><strong>Persona com sotaque:</strong> esta voz é de outro idioma. A narração sai no idioma do roteiro, com o sotaque dela. É de propósito, e o MOTOR MORPH não trata esse sotaque como erro. Se o roteiro está em outra língua, escolha o idioma do projeto na <a className="link-p" href={hrefDe("/p/" + U(id) + "/ideia")}>Ideia</a>.</p>
        </div>
      )}

      {s.rt && !s.aprov && <p className="voz-nota">Aprove o roteiro antes de narrar. <a className="link-p" href={hrefDe("/p/" + U(id) + "/roteiro")}>ir ao roteiro</a></p>}
      {!s.rt && <p className="voz-nota">Ainda não há roteiro. <a className="link-p" href={hrefDe("/p/" + U(id) + "/roteiro")}>ir ao roteiro</a></p>}

      <div className="cartao-pe">
        {!animado && <button type="button" className="bt" onClick={aoPrevia} disabled={!s.pode || !!p.voz || !!ocupado} title={tituloPrevia}>Sim, gerar a prévia de 10 s</button>}
        <button type="button" className="bt bt-principal empurra" data-fn="rv_narrar" onClick={aoNarrar} disabled={!s.pode || !!ocupado} title={s.pode ? undefined : s.motivo}>
          {p.voz ? "Narrar de novo" : "Narrar o roteiro"}
        </button>
      </div>
      {!s.pode && s.motivo && <p className="texto-p voz-motivo">{s.motivo}.</p>}
      {s.pode && !p.voz && animado && <p className="texto-p voz-motivo">{s.motor === "vozlab" ? "A narração usa a placa de vídeo" : "A voz vai pela internet"}; depois a IA escreve as cenas e o vídeo é gravado na placa. Só roda depois de você confirmar.</p>}
      {s.pode && !p.voz && !animado && <p className="texto-p voz-motivo">A prévia faz o bloco 1 (cerca de 1 min) e para. {s.motor === "vozlab" ? "Os dois botões usam a placa de vídeo" : "A voz vai pela internet e o resto usa a placa de vídeo; os dois botões"} só rodam depois de você confirmar.</p>}
    </section>
  );
}

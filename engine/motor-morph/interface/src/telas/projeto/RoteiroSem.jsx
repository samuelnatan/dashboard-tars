// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { FileText, Sparkles } from "lucide-react";
import { fmt, frase, minutos, refsCheias, useNomesEstilo } from "./comum.js";
import RoteiroNerd from "./RoteiroNerd.jsx";

// projeto ainda sem roteiro: escrevendo agora, ou pronto para escrever / colar
export default function RoteiroSem({ p, id, ocupado, aoEscrever, aoColar, aoMudou, aoLerNerd }) {
  const nomes = useNomesEstilo(true);
  const e = p.entrada || {};
  const rodando = p.estado === "rodando";
  const falhou = p.estado === "falhou" && p.falhou_em === "roteiro";
  const n = refsCheias(e).length, estilo = (e.motion || {}).estilo;

  if (rodando) {
    return (
      <section className="vazio" role="status" aria-live="polite">
        <span className="vazio-ico"><Sparkles className="ico" /></span>
        <h3>Escrevendo o roteiro…</h3>
        <p>{frase(p)}. Esta tela atualiza sozinha.</p>
      </section>
    );
  }
  return (
    <section className="vazio rt-sem">
      <span className="vazio-ico"><FileText className="ico" /></span>
      <h3>Pronto para escrever</h3>
      <p>A Motor MORPH escreve com tudo o que você escolheu. Ou cole o texto que você já tem.</p>
      <dl className="rt-resumo">
        <div><dt>Tema</dt><dd>{e.titulo || "—"}</dd></div>
        <div><dt>Tamanho</dt><dd>~{fmt(e.chars_alvo || 0)} caracteres · ~{minutos(e.chars_alvo, p)} min</dd></div>
        <div><dt>Referências</dt><dd>{n || "nenhuma"}</dd></div>
        {e.animado ? <div><dt>Estilo</dt><dd>Vídeo 100% animado</dd></div>
          : <div><dt>Motion</dt><dd>{estilo ? nomes[estilo] || estilo : "—"}</dd></div>}
      </dl>
      {falhou && <p className="rt-erro" role="alert">Parou ao escrever: {p.erro || "erro sem detalhe"}</p>}
      <div className="fila">
        <button type="button" className="bt bt-principal" onClick={aoEscrever} disabled={!!ocupado} data-fn="rv_escrever">
          <Sparkles className="ico ico-p" />{ocupado === "escrever" ? "Mandando escrever…" : "Escrever o roteiro (usa IA)"}
        </button>
        <button type="button" className="bt" onClick={aoColar} disabled={!!ocupado} data-fn="nv_ja_tenho_texto">
          <FileText className="ico ico-p" />Já tenho o texto
        </button>
      </div>
      <p className="texto-p">A IA de texto escreve com tudo acima. Você lê, aprova ou pede mudança na conversa.</p>
      <RoteiroNerd p={p} id={id} desligado={!!ocupado} aoMudou={aoMudou} aoLer={aoLerNerd} />
    </section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ExternalLink } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import Sinal from "./Sinais.jsx";
import Chamados from "./Chamados.jsx";
import PeFechar from "./PeFechar.jsx";
import { SELO_GUARDA, dataCurta, duracao, hrefDoStudio, nomeDaRua, palavraDoEstado } from "./comum.js";
import { useFicha } from "./dados.js";

// ficha da casa (GET /api/reinado/casa): o que faz agora, últimos passos, tempos, falhas e chamados
export default function FichaCasa({ rua, casa, aoFechar }) {
  const { r, erro, carregando } = useFicha("casa", { rua: rua.id, casa });
  const falhas = r && r.falhas;
  const tempo = r && r.tempo_medio_s;
  // reprovações e erros só aparecem quando houver algum
  const contas = [falhas && falhas.reprovacoes_de_bloco > 0 && `Blocos reprovados: ${falhas.reprovacoes_de_bloco}`, falhas && falhas.tracebacks_no_registro > 0 && `Erros no registro: ${falhas.tracebacks_no_registro}`].filter(Boolean);
  return (
    <Janela titulo={`Ficha da casa${r ? ": " + r.nome : ""}`} aoFechar={aoFechar} pe={<PeFechar aoFechar={aoFechar} />}>
      <div className="ci-ficha" data-fn="ci_ficha_casa">
        {carregando && <p className="texto-p" role="status">Lendo a casa…</p>}
        {erro && <p className="ci-faixa ci-faixa-aviso" role="alert">Não deu para ler a casa: {erro}</p>}
        {r && (
          <>
            <p><strong>{r.nome}</strong> ({r.etapa_nome}), {r.rua && nomeDaRua(r.rua.nome)}. Moradora: {r.moradora || "não informado"}{r.em_obras ? " (em obras: ainda sem desenho próprio)" : ""}</p>
            <p className="ci-linha-estado"><Sinal estado={r.estado} decorativo /> <strong className="ci-palavra">{palavraDoEstado(r.estado)}</strong></p>
            {r.selo_guarda && <p data-fn="ci_selo_guarda">Selo da guarda: <strong>{SELO_GUARDA[r.selo_guarda] || "não informado"}</strong></p>}

            <h3>Faz agora</h3>
            {(r.fazendo_agora || []).length === 0 ? <p className="texto-p">Parada: nada em andamento.</p> : (
              <ul>{r.fazendo_agora.map(f => {
                const href = hrefDoStudio(f.endereco);
                return (
                  <li key={f.video}>
                    {f.titulo || f.video}: {f.texto || "não informado"}{f.certeza === "inferido" ? " (estimado)" : ""}{" "}
                    {href && <a className="ci-link" href={href}>Abrir no Studio<ExternalLink className="ico ico-p" aria-hidden="true" /></a>}
                  </li>
                );
              })}</ul>
            )}

            {r.ultimo_passo && (
              <>
                <h3>Último passo</h3>
                <p>{`${r.etapa_nome}${r.ultimo_passo.titulo ? `: ${r.ultimo_passo.titulo}` : ""}`}</p>
              </>
            )}

            <h3>Últimas vezes</h3>
            {(r.ultimas_vezes || []).length === 0 ? <p className="texto-p">Ainda sem registro.</p> : (
              <ul>{r.ultimas_vezes.map((u, i) => <li key={i}>{u.titulo || u.video}: {duracao(u.segundos)}, {dataCurta(u.dia)}</li>)}</ul>
            )}
            {tempo && (tempo.video_inteiro != null || tempo.bloco != null) && (
              <p>
                Tempo comum:{tempo.video_inteiro != null && ` vídeo inteiro ${duracao(tempo.video_inteiro)} (de ${tempo.amostras?.video_inteiro ?? 0} ${tempo.amostras?.video_inteiro === 1 ? "vídeo" : "vídeos"})`}{tempo.video_inteiro != null && tempo.bloco != null && ";"}{tempo.bloco != null && ` por bloco ${duracao(tempo.bloco)} (de ${tempo.amostras?.bloco ?? 0} ${tempo.amostras?.bloco === 1 ? "bloco" : "blocos"})`}.
              </p>
            )}

            <h3>Falhas</h3>
            {falhas ? (
              <>
                <p>Agora: {(falhas.atual || "nenhuma").replace(/\.+$/, "")}.{contas.length > 0 && ` ${contas.join(". ")}.`}</p>
                {contas.length > 0 && <p className="texto-p">Contagem aproximada.</p>}
              </>
            ) : <p className="texto-p">não informado</p>}

            {r.ultimo_aviso && <p>Último aviso: {r.ultimo_aviso.mensagem || r.ultimo_aviso.codigo}{r.ultimo_aviso.titulo ? ` (${r.ultimo_aviso.titulo})` : ""}</p>}
            <h3>Chamados desta casa</h3>
            <Chamados chamados={r.chamados} />
          </>
        )}
      </div>
    </Janela>
  );
}

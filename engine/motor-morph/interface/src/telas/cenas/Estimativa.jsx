// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import Janela from "../../casco/Janela.jsx";
import { MAT, fmt } from "../projeto/comum.js";
import { estimar } from "./dados.js";

// a conta das cenas por origem do material; o preço por imagem e por token o servidor ainda não devolve
export default function Estimativa({ p, cenas, config, aoFechar }) {
  const t = estimar(cenas, p);
  const gerador = ((config && config.dados) || {}).imagem_ia;
  const linhas = [
    ["Material real (bancos, vídeos e acervos)", t.real, "não gasta crédito de geração"],
    ["Seus arquivos", t.proprio, "não gasta crédito"],
    ["Motion", t.motion, "feito na sua placa de vídeo, sem crédito"],
    ["Imagem gerada por IA", t.ia, gerador === "desligado" ? "gerador desligado em Configurar APIs" : "cada uma gasta crédito do gerador"],
    ["Ainda sem material", t.sem, "se nada servir na busca, pode virar imagem gerada"]
  ];
  return (
    <Janela titulo="Estimar créditos e tokens" aoFechar={aoFechar} pe={<button type="button" className="bt" onClick={aoFechar}>Fechar</button>}>
      <div className="cn-est" data-fn="pr_estimar_creditos">
        <p className="texto-p">Material real × gerado por IA neste vídeo. Material real não gasta crédito de geração; imagem gerada por IA gasta.</p>
        {t.total ? (
          <dl className="cn-tab">
            {linhas.map(([n, q, d]) => [
              <dt key={n + "t"}>{n}</dt>,
              <dd key={n + "d"}><strong>{q} cena{q === 1 ? "" : "s"}</strong> · {d}</dd>
            ])}
          </dl>
        ) : t.tipos ? (
          <p className="texto-p">Plano do material: {MAT.filter(([k]) => t.tipos[k]).map(([k, n]) => `${t.tipos[k]}% ${n.toLowerCase()}`).join(" · ") || "—"}. A conta por cena aparece depois de planejar as cenas.</p>
        ) : (
          <p className="texto-p">Planeje as cenas na Direção visual para ter a conta por cena.</p>
        )}
        <p className="texto-p">Roteiro: {t.caracteres ? `${fmt(t.caracteres)} caracteres` : "ainda sem roteiro"}. A IA de texto gasta tokens para escrever o roteiro e o juiz visual gasta ao conferir cada material.</p>
        <p className="cn-pendencia" role="status">Quanto custa cada imagem gerada e cada token: ainda não disponível. O MOTOR MORPH ainda não devolve esses preços.</p>
      </div>
    </Janela>
  );
}

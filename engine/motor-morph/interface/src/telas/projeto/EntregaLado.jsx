// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback } from "react";
import { Dices, SlidersHorizontal, Video } from "lucide-react";
import { lerSorteio, opcoesDe, recodifica, useCarga } from "./dadosEntrega.js";
import { Breve, Dobra, ErroCarga } from "./EntregaPecas.jsx";
import EntregaMiniatura from "./EntregaMiniatura.jsx";
import EntregaPublicar from "./EntregaPublicar.jsx";
import EntregaFlow from "./EntregaFlow.jsx";

const CODEC = { h264: "H.264", hevc: "HEVC" };
const QUAL = { recomendada: "Recomendada" };

function LinhaBreve({ rotulo, opcoes }) {
  return (
    <div className="en-opcao-linha em-breve" aria-disabled="true">
      <span>{rotulo}</span>
      <div className="segmentos seg-mini" role="group" aria-label={rotulo}>
        {opcoes.map(o => <button key={o} type="button" disabled>{o}</button>)}
      </div>
      <Breve />
    </div>
  );
}

export default function EntregaLado({ p, id }) {
  const x = opcoesDe(p.entrada);
  const ler = useCallback(() => lerSorteio(id), [id]);
  const s = useCarga(ler);
  const sd = s.dados;
  const codec = CODEC[x.codec] || String(x.codec || "");
  const qual = QUAL[x.qualidade] || String(x.qualidade || "");
  const coreo = ((sd && sd.coreografias) || []).map(c => `${c.nome} ×${c.vezes}`).join(" · ");
  const over = ((sd && sd.overlays) || []).map(o => `${o.tipo} ${o.animacao} ×${o.vezes}`).join(" · ");
  const animado = !!(p.entrada || {}).animado;  // sem miniatura, sorteio de variações nem imagens do Flow
  return (
    <>
      {!animado && <EntregaMiniatura id={id} />}
      <EntregaPublicar p={p} />

      <Dobra icone={Video} titulo="Qualidade e codec" resumo={`${qual} · ${codec}`} data-fn="en_qualidade_codec">
        <ul className="en-lista-var">
          <li><span>Qualidade</span><span>{qual}</span></li>
          <li><span>Codec</span><span>{codec}</span></li>
          <li><span>Ao exportar</span><span>{recodifica(x) ? "recodifica na placa de vídeo" : "cópia sem recodificar"}</span></li>
        </ul>
        <p className="texto-p">A exportação usa a qualidade e o codec gravados neste projeto. H.264 abre em qualquer lugar. HEVC deixa o arquivo menor.</p>
        <LinhaBreve rotulo="Resolução" opcoes={["720p", "1080p", "1440p"]} />
        <LinhaBreve rotulo="Trocar o codec aqui" opcoes={["H.264", "HEVC"]} />
        <LinhaBreve rotulo="Trocar a qualidade aqui" opcoes={["Normal", "Alta", "Máxima"]} />
      </Dobra>

      <Dobra icone={SlidersHorizontal} titulo="Opções avançadas" resumo="Ainda não disponível nesta tela">
        <LinhaBreve rotulo="Quadros por segundo" opcoes={["24", "30", "60"]} />
        <LinhaBreve rotulo="Taxa de bits" opcoes={["Automática", "Fixa"]} />
        <div className="en-opcao-linha em-breve" aria-disabled="true">
          <span>Volume no padrão do YouTube</span><span className="en-chave" aria-hidden="true" /><Breve />
        </div>
      </Dobra>

      {!animado && <Dobra icone={Dices} titulo="Variações deste vídeo" resumo="O que o sorteio escolheu" data-fn="en_variacoes">
        {s.erro && !sd ? <ErroCarga texto="Sem sorteio registrado para este vídeo." aoTentar={s.recarregar} />
          : !sd ? <p className="texto-p" role="status">conferindo o que foi sorteado…</p>
          : sd.variacoes ? (
            <>
              <p className="texto-p"><strong className="en-forte">{sd.variacoes} variações</strong> sorteadas só para este vídeo.</p>
              {(coreo || over) && (
                <ul className="en-lista-var">
                  {coreo && <li><span>Imagens</span><span title={coreo}>{coreo}</span></li>}
                  {over && <li><span>Motion por cima</span><span title={over}>{over}</span></li>}
                </ul>
              )}
            </>
          ) : <p className="texto-p">Este vídeo foi feito antes das coreografias (ou ainda não foi renderizado).</p>}
      </Dobra>}

      {!animado && <EntregaFlow p={p} id={id} />}
    </>
  );
}

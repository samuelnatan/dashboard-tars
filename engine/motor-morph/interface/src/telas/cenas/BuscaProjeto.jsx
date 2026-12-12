// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { salvarBusca } from "./dados.js";
import { Chave } from "./pecas.jsx";
import ModoBusca from "./ModoBusca.jsx";

const YT = [["cc", "Creative Commons primeiro; outros canais só na reserva (até 7 s, sem o áudio)"],
  ["fair_use", "Qualquer vídeo, transformado: sem o áudio original, até 7 s por trecho, com crédito (fair use)"]];

// configurar a busca do vídeo inteiro (o "Busca e mistura de materiais" da tela atual)
export default function BuscaProjeto({ id, p, config, recarregar, bloqueado }) {
  const avisar = useAvisar();
  const e = p.entrada || {};
  const b = { proporcao: "auto", real_pct: 60, so_cc: false, ...(e.busca || {}) };
  const [gravando, setGravando] = useState("");
  const [real, setReal] = useState(b.real_pct);
  const curto = e.formato === "9:16";
  const yt = e.youtube_modo || ((config && config.dados) || {}).youtube_modo || "cc";
  const desliga = !!gravando || bloqueado;

  const salvar = async (qual, fazer) => {
    setGravando(qual);
    try { await fazer(); await recarregar(); avisar("Salvo. Vale na próxima busca de materiais."); } catch (er) { avisar(er.message, "erro"); }
    setGravando("");
  };

  return (
    <section className="cartao compacto cn-buscap" aria-labelledby="cn-buscap-t" data-fn="pr_buscar_materiais">
      <h3 id="cn-buscap-t" className="titulo-secao">Busca e mistura de materiais</h3>
      <p className="texto-p">A busca do vídeo inteiro (busca, confere e renderiza só as cenas alteradas) roda na Produção. Aqui você ajusta como ela procura.</p>
      {curto ? (
        <div className="cn-campo">
          <span>Filmagem real × imagem gerada (independe da porcentagem de motion)</span>
          <div className="fila">
            {[["auto", "Automático"], ["manual", "Proporção manual"]].map(([k, n]) => (
              <button key={k} type="button" className={"chip" + (b.proporcao === k ? " ativo" : "")} aria-pressed={b.proporcao === k} disabled={desliga}
                onClick={() => salvar("prop", () => salvarBusca(id, p, { proporcao: k }))}>{n}</button>
            ))}
          </div>
          {b.proporcao === "manual" ? (
            <>
              <label className="cn-campo">Real {real}% · gerado {100 - real}%
                <input type="range" min="0" max="100" step="5" value={real} onChange={ev => setReal(+ev.target.value)} /></label>
              <button type="button" className="bt bt-pequeno" disabled={desliga} onClick={() => salvar("real", () => salvarBusca(id, p, { real_pct: real }))}>Salvar a proporção</button>
            </>
          ) : <p className="texto-p">Procura mídia real pertinente nas fontes ligadas; só gera imagem quando nada serve.</p>}
        </div>
      ) : <p className="texto-p">Vídeo longo: a proporção de cada material fica no painel de montagem do storyboard.</p>}

      <ModoBusca id={id} p={p} recarregar={recarregar} />

      <label className="cn-campo">
        <span>Filmagem do YouTube neste projeto</span>
        <select className="campo" value={yt} disabled={desliga} onChange={ev => { const v = ev.target.value; salvar("yt", () => configurar(id, { youtube_modo: v })); }}>
          {YT.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
      </label>
      <Chave ligada={!!b.so_cc} desligada={desliga} titulo="Só clipes com licença Creative Commons"
        aoMudar={v => salvar("cc", () => salvarBusca(id, p, { so_cc: v }))} />
      {bloqueado && <p className="texto-p" role="status">A produção está rodando: a busca pode ser ajustada quando ela terminar.</p>}
    </section>
  );
}

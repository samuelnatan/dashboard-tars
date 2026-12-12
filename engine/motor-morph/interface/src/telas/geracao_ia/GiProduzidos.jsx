// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Copy, FolderOpen } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { copiar } from "../fila/dados.js";
import { mostrarArquivo, nomeDoSite, quando, urlArquivo } from "./dados.js";

function Quadro({ i }) {
  if (i.tipo === "video" && i.existe) return <video className="gi-midia" src={urlArquivo(i.id)} controls preload="none" aria-label={"Vídeo: " + i.prompt.slice(0, 60)} />;
  if (i.tem_copia) return <img className="gi-midia" src={urlArquivo(i.id)} loading="lazy" alt={"Imagem: " + i.prompt.slice(0, 60)} />;
  return <div className="gi-midia gi-sem">{i.tipo === "video" ? "vídeo fora da pasta (o MOTOR MORPH não guarda cópia de vídeo)" : "arquivo movido"}</div>;
}

function Cartao({ i, sites, avisar }) {
  const [tudo, setTudo] = useState(false);
  const agir = async (f, ok) => { try { await f(); if (ok) avisar(ok); } catch (x) { avisar(x.message || String(x), "erro"); } };
  return (
    <article className="gi-item">
      <Quadro i={i} />
      <div className="gi-corpo">
        <p className={"gi-prompt" + (tudo ? "" : " gi-corta")}>{i.prompt}</p>
        {i.prompt.length > 140 && <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setTudo(t => !t)} aria-expanded={tudo}>{tudo ? "ver menos" : "ver tudo"}</button>}
        <p className="linha-meta">{nomeDoSite(sites, i.site)} · {quando(i.quando)}</p>
        <p className="linha-meta gi-quebra">{i.destino}{i.caminho ? ` · ${i.caminho}` : ""}</p>
        {i.faltou && <p className="fl-alerta" role="status">O site não mostrou estas opções: {i.faltou.split(",").map(k => sites.find(s => s.id === i.site)?.controles.find(c => c.key === k)?.label || k).join(", ")}. O pedido seguiu.</p>}
        <div className="fila">
          <button type="button" className="bt bt-pequeno" onClick={() => agir(() => copiar(i.prompt), "Prompt copiado.")}><Copy className="ico ico-p" />Copiar o prompt</button>
          <button type="button" className="bt bt-pequeno" onClick={() => agir(() => mostrarArquivo(i.id))} disabled={!i.existe} title={i.existe ? undefined : "O arquivo final não está mais na pasta de destino"}><FolderOpen className="ico ico-p" />Mostrar na pasta</button>
        </div>
      </div>
    </article>
  );
}

export default function GiProduzidos({ tela }) {
  const avisar = useAvisar();
  const [site, setSite] = useState("");
  const itens = tela.produzidos.filter(i => !site || i.site === site);
  const usados = [...new Set(tela.produzidos.map(i => i.site))];
  return (
    <section className="cartao" aria-label="O que foi produzido" data-fn="gi_produzidos">
      <div className="cartao-cab">
        <h2 className="titulo-secao">O que foi produzido</h2>        <label className="gi-campo"><span className="rotulo">Site</span>
          <select className="campo" value={site} onChange={ev => setSite(ev.target.value)}>
            <option value="">todos</option>
            {usados.map(s => <option key={s} value={s}>{nomeDoSite(tela.sites, s)}</option>)}
          </select>
        </label>
      </div>
      {!itens.length ? <p className="texto-p" role="status">Nada chegou ainda. O que você pedir por aqui e a extensão gerar aparece aqui, com o prompt e a pasta.</p> : (
        <div className="gi-grade">{itens.map(i => <Cartao key={i.id} i={i} sites={tela.sites} avisar={avisar} />)}</div>
      )}
    </section>
  );
}

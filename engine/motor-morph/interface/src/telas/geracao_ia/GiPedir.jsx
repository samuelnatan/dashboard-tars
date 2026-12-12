// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Send } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { gravarOpcoes, pedirImagens, prompts } from "./dados.js";

export default function GiPedir({ tela, aceite, viva, aoMudar }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [pasta, setPasta] = useState("Geração IA");
  const [retrato, setRetrato] = useState("0");
  const [mandando, setMandando] = useState(false);
  const midia = tela.sites.filter(s => s.modo === "media");
  const n = prompts(texto).length;

  const trocarSite = async ev => {
    try { await gravarOpcoes({ site_pedidos: ev.target.value }); aoMudar(); } catch (x) { avisar(x.message || String(x), "erro"); }
  };
  const mandar = async () => {
    setMandando(true);
    try {
      const r = await pedirImagens({ prompts: prompts(texto), pasta, retrato: retrato === "1" });
      avisar(`${r.na_fila} ${r.na_fila === 1 ? "pedido" : "pedidos"} na fila; chegam em Downloads/${r.pasta}.` + (viva ? "" : " A extensão não está conectada: os pedidos ficam esperando até ela voltar."));
      setTexto("");
      aoMudar();
    } catch (x) { avisar(x.message || String(x), "erro"); } finally { setMandando(false); }
  };

  return (
    <section className="cartao" aria-label="Pedir imagens" data-fn="gi_pedir">
      <div className="cartao-cab"><h2 className="titulo-secao">Pedir imagens</h2></div>
      <div className="pilha">
        <label className="gi-campo"><span className="rotulo">Prompts (um por parágrafo, separados por uma linha em branco)</span>
          <textarea className="campo" rows={5} value={texto} onChange={ev => setTexto(ev.target.value)} />
        </label>
        <div className="fila gi-linha">
          <label className="gi-campo"><span className="rotulo">Pasta de saída</span>
            <input className="campo" value={pasta} onChange={ev => setPasta(ev.target.value)} maxLength={80} />
          </label>
          <label className="gi-campo"><span className="rotulo">Formato</span>
            <select className="campo" value={retrato} onChange={ev => setRetrato(ev.target.value)}>
              <option value="0">16:9 (horizontal)</option>
              <option value="1">9:16 (vertical)</option>
            </select>
          </label>
          <label className="gi-campo"><span className="rotulo">Site dos pedidos</span>
            <select className="campo" value={tela.site_pedidos || ""} onChange={trocarSite}>
              <option value="">o site que estiver aberto</option>
              {midia.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
        </div>
        <div className="fila">
          <button type="button" className="bt bt-principal bt-pequeno" onClick={mandar} disabled={!aceite || !n || !pasta.trim() || mandando}>
            <Send className="ico ico-p" />{mandando ? "Mandando…" : "Mandar para o site"}
          </button>
          {!aceite && <span className="texto-p" role="status">Falta aceitar o risco. <a href={hrefDe("/navegador")}>Aceitar na tela Geração no navegador</a></span>}
          {aceite && (!n || !pasta.trim()) && <span className="texto-p" role="status">{!n ? "Escreva pelo menos um prompt para poder mandar." : "Diga a pasta de saída para poder mandar."}</span>}
        </div>
      </div>
    </section>
  );
}

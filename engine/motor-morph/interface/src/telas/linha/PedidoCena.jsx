// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import DoisToques from "./DoisToques.jsx";
import { linhaApi } from "./dados.js";
import "../../estilo/linha.css";

const TIPO = { estoque: "vídeo ou foto de banco", ia: "imagem gerada", motion: "motion (animação com texto)" };

// "Escreva o que quer nesta cena": a Motor MORPH propõe o material novo; só o clique em aplicar grava e refaz esta cena
export default function PedidoCena({ id, n, desligado, aoFeito, avisar, ...resto }) {
  const [pedido, setPedido] = useState("");
  const [r, setR] = useState(null);
  const [pensando, setPensando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => { setR(null); setErro(""); }, [n]);
  const pedir = async () => {
    if (!pedido.trim()) { setErro("Escreva o que você quer nesta cena."); return; }
    setPensando(true); setErro(""); setR(null);
    try { setR(await linhaApi(id, "pedido-cena", { cena: n, pedido })); } catch (er) { setErro(er.message || String(er)); } finally { setPensando(false); }
  };
  const aplicar = async () => {
    try {
      const x = await linhaApi(id, "pedido-cena", { cena: n, aplicar: r.proposta });
      setR(null); setPedido("");
      aoFeito(x.feito);
    } catch (er) { avisar(er.message || String(er), "erro"); }
  };
  const pr = r && r.proposta;
  return (
    <div className="prop pedido-cena" {...resto}>
      <label className="prop-cab" htmlFor={"pedido-cena-" + n}><span className="rotulo">Escreva o que quer nesta cena</span></label>
      <textarea id={"pedido-cena-" + n} className="campo campo-p" rows={3} maxLength={1000} disabled={desligado || pensando} value={pedido}
        placeholder="Ex.: troca por uma foto antiga de um laboratório dos anos 70" onChange={ev => setPedido(ev.target.value)} />
      <div className="acoes-peca">
        <button type="button" className="bt bt-pequeno" disabled={desligado || pensando} onClick={pedir}
          title="A Motor MORPH lê a fala desta cena e propõe o material novo; nada muda até você aplicar">
          <Sparkles className="ico ico-p" />{pensando ? "A Motor MORPH está pensando…" : "Pedir à Motor MORPH"}
        </button>
      </div>
      {erro && <p className="texto-p pedido-erro" role="alert">{erro}</p>}
      {pr && (
        <div className="pedido-proposta" role="status">
          {r.resposta && <p className="texto-p">{r.resposta}</p>}
          <dl className="lt-dados">
            <div><dt>Material</dt><dd>{TIPO[pr.tipo] || pr.tipo}</dd></div>
            {pr.descricao && <div><dt>Na tela</dt><dd>{pr.descricao}</dd></div>}
            {pr.busca.length > 0 && <div><dt>Busca</dt><dd>{pr.busca.join(" · ")}</dd></div>}
            {pr.tipo === "ia" && pr.prompt_ia && <div><dt>Imagem</dt><dd>{pr.prompt_ia}</dd></div>}
            {pr.tipo === "motion" && pr.motion_texto && <div><dt>Texto</dt><dd>{pr.motion_texto}</dd></div>}
          </dl>
          <div className="acoes-peca">
            <DoisToques disabled={desligado} sim="Sim, refazer na placa" pergunta={`Gravar isto na cena ${n + 1} e refazer só ela? Usa a placa de vídeo.`}
              aoConfirmar={aplicar}><Check className="ico ico-p" />Aplicar e refazer só esta cena</DoisToques>
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setR(null)}>Descartar</button>
          </div>
          {r.ia && <p className="texto-p">Proposta de {r.ia}.</p>}
        </div>
      )}
    </div>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Video } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";

// como quero os takes e o que nunca pode aparecer: gravados na câmera do projeto, como na tela clássica
export default function Takes({ id, p, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const cam = (p.entrada || {}).camera || {};
  const [f, setF] = useState({ takes: cam.takes || "", nunca: cam.nunca || "" });
  const [salvando, setSalvando] = useState(false);
  const gravar = async mud => {
    setSalvando(true);
    try { await configurar(id, { camera: { ...cam, ...mud } }); avisar("Takes salvos."); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setSalvando(false); }
  };
  const aoSair = k => { if (f[k] !== (cam[k] || "")) gravar({ [k]: f[k] }); };
  return (
    <section className="cartao compacto" data-fn="nv_takes">
      <div className="cartao-cab"><span className="rotulo">Takes do vídeo</span><Video className="ico ico-p" /></div>
      <label className="dv-chave"><span>Variar planos automaticamente</span>
        <input type="checkbox" checked={cam.variar !== false} disabled={salvando || bloqueado} onChange={ev => gravar({ variar: ev.target.checked })} /></label>
      <p className="texto-p">Alterna planos gerais, médios e closes para manter dinamismo.</p>
      <label className="dv-cg"><span className="rotulo">Como quero os takes</span>
        <textarea className="campo" rows={3} maxLength={400} placeholder="Tipo de planos, movimentos ou enquadramentos que você prefere" value={f.takes}
          onChange={ev => setF(x => ({ ...x, takes: ev.target.value }))} onBlur={() => aoSair("takes")} disabled={bloqueado} /></label>
      <label className="dv-cg"><span className="rotulo">O que nunca pode aparecer</span>
        <textarea className="campo" rows={2} maxLength={400} placeholder="Elementos, locais, objetos, marcas ou situações a evitar" value={f.nunca}
          onChange={ev => setF(x => ({ ...x, nunca: ev.target.value }))} onBlur={() => aoSair("nunca")} disabled={bloqueado} /></label>
      <p className="texto-p">Instrução manual tem prioridade sobre as configurações automáticas. Vale para todas as cenas deste vídeo, no próximo storyboard.</p>
      <p className="texto-p" role="status">{salvando ? "Salvando…" : ""}</p>
    </section>
  );
}

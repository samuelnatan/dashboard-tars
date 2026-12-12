// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { FONTES, salvarBusca, salvarFontes } from "./dados.js";
import { Chave } from "./pecas.jsx";

// critérios de busca: o que precisa aparecer, fontes e licença (salvos no projeto, como na tela atual)
export default function Criterios({ id, p, recarregar }) {
  const avisar = useAvisar();
  const campo = useId();
  const e = p.entrada || {}, b = e.busca || {}, bf = e.busca_fontes || {};
  const [ver, setVer] = useState(b.o_que_ver || "");
  const [fontes, setFontes] = useState(() => Object.fromEntries(FONTES.map(([k]) => [k, (bf.fontes || {})[k] !== false])));
  const [gratis, setGratis] = useState(bf.priorizar_gratis !== false);
  const [licenca, setLicenca] = useState(bf.exigir_licenca !== false);
  const [gravando, setGravando] = useState(false);
  const tm = useRef(null), pend = useRef(null), pRef = useRef(p);
  useEffect(() => { pRef.current = p; });

  const gravarVer = v => salvarBusca(id, pRef.current, { o_que_ver: v }).then(() => recarregar()).catch(er => avisar(er.message, "erro"));
  // quem sai da tela antes do tempo não perde o que escreveu
  useEffect(() => () => { clearTimeout(tm.current); if (pend.current != null) gravarVer(pend.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mudarVer = v => {
    setVer(v); pend.current = v; clearTimeout(tm.current);
    tm.current = setTimeout(() => { pend.current = null; gravarVer(v); }, 600);
  };

  const gravarFontes = async mud => {
    const v = { fontes, priorizar_gratis: gratis, exigir_licenca: licenca, ...mud };
    setGravando(true);
    try {
      await salvarFontes(id, v);
      setFontes(v.fontes); setGratis(v.priorizar_gratis); setLicenca(v.exigir_licenca);
      await recarregar();
    } catch (er) { avisar(er.message, "erro"); }
    setGravando(false);
  };
  const gravarMarca = async v => {
    setGravando(true);
    try { await salvarBusca(id, pRef.current, { aceitar_marca: v }); await recarregar(); } catch (er) { avisar(er.message, "erro"); }
    setGravando(false);
  };

  return (
    <div className="cn-crit" data-fn="pr_criterios_cena">
      <label className="cn-campo" htmlFor={campo}>
        <span>O que precisa aparecer?</span>
        <input id={campo} className="campo" maxLength={400} placeholder="Objeto correto, época, local e contexto…" value={ver} onChange={ev => mudarVer(ev.target.value)} />
      </label>
      <p className="texto-p">Vale para a busca de todas as cenas deste vídeo. Salva sozinho.</p>
      <fieldset className="cn-fontes" disabled={gravando}>
        <legend className="cn-rot">Fontes</legend>
        {FONTES.map(([k, n]) => (
          <label key={k} className="cn-ck">
            <input type="checkbox" checked={!!fontes[k]} onChange={ev => gravarFontes({ fontes: { ...fontes, [k]: ev.target.checked } })} />{n}
          </label>
        ))}
      </fieldset>
      <Chave ligada={gratis} desligada={gravando} titulo="Priorizar fontes gratuitas" aoMudar={v => gravarFontes({ priorizar_gratis: v })} />
      <Chave ligada={licenca} desligada={gravando} titulo="Exigir licença compatível" aoMudar={v => gravarFontes({ exigir_licenca: v })} />
      <Chave ligada={!!b.aceitar_marca} desligada={gravando} titulo="Aceitar marca d'água"
        texto="Não resolve licença: sem licença comprovada, vira pendência." aoMudar={gravarMarca} />
      <a className="bt bt-fantasma bt-pequeno cn-crit-link" href={hrefDe("/p/" + U(id) + "/roteiro")} data-fn="pr_criterios_cena">
        <Pencil className="ico ico-p" />Editar instruções (no storyboard do roteiro)
      </a>
      <p className="texto-p">Baixar um material não concede direito de uso. Serviços externos: <a href={hrefDe("/conexoes")}>abrir conexões</a>.</p>
    </div>
  );
}

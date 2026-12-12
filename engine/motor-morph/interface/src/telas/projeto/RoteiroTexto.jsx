// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { fmt, minutos } from "./comum.js";
import { avisoAlvo } from "./dadosRoteiro.js";

// colar um roteiro pronto ou editar o texto inteiro; salvar aprova (como na tela atual)
export default function RoteiroTexto({ titulo, inicial, alvo, p, ocupado, aoFechar, aoSalvar }) {
  const [txt, setTxt] = useState(inicial || "");
  const [confirma, setConfirma] = useState(false);
  const ref = useRef(null);
  // a Janela põe o foco no primeiro botão; o campo de texto é o que importa aqui
  useEffect(() => { const t = setTimeout(() => ref.current && ref.current.focus(), 0); return () => clearTimeout(t); }, []);
  const n = txt.trim().length, aviso = avisoAlvo(txt, alvo);
  const salvar = async () => {
    if (aviso && !confirma) { setConfirma(true); return; }
    setConfirma(false);
    if (await aoSalvar(txt)) aoFechar();
  };
  const pe = (
    <>
      <button type="button" className="bt bt-fantasma" onClick={confirma ? () => setConfirma(false) : aoFechar}>{confirma ? "Não" : "Cancelar"}</button>
      <button type="button" className="bt bt-principal" onClick={salvar} disabled={ocupado || !n}>
        <Check className="ico ico-p" />{ocupado ? "Salvando…" : confirma ? "Sim, salvar e aprovar" : "Salvar e aprovar"}
      </button>
    </>
  );
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={pe}>
      <label className="texto-2" htmlFor="rt-texto">Cole ou escreva o roteiro. Os blocos são os parágrafos: separe com uma linha em branco.</label>
      <textarea ref={ref} id="rt-texto" className="campo rt-area" value={txt} placeholder="Cole ou escreva o roteiro…"
        onChange={ev => { setTxt(ev.target.value); setConfirma(false); }} />
      <p className="texto-p" aria-live="polite">{fmt(n)} caracteres · ~{n ? minutos(n, p) : 0} min (estimativa)</p>
      <p className="texto-p texto-3">Salvar aprova este texto como o roteiro do vídeo (mínimo de 50 caracteres).</p>
      {confirma && <p className="rt-erro" role="alert">{aviso}</p>}
    </Janela>
  );
}

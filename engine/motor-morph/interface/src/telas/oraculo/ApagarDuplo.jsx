// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

// apagar pede o segundo toque na própria tela, dizendo o que vai embora (nada da janela de confirmação do navegador)
export default function ApagarDuplo({ rotulo, rotuloAria, pergunta, aoApagar, pequeno = true, ...resto }) {
  const [confirmando, setConfirmando] = useState(false);
  const [rodando, setRodando] = useState(false);
  const primeiro = useRef(null);
  const nao = useRef(null);
  const voltar = useRef(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  useEffect(() => {
    if (confirmando && nao.current) nao.current.focus();
    else if (!confirmando && voltar.current && primeiro.current) { voltar.current = false; primeiro.current.focus(); }
  }, [confirmando]);

  const sim = async () => {
    setRodando(true);
    try { await aoApagar(); } finally {
      if (vivo.current) { setRodando(false); setConfirmando(false); }
    }
  };
  const classe = "bt oc-perigo" + (pequeno ? " bt-pequeno" : "");

  if (!confirmando) {
    return (
      <button ref={primeiro} type="button" className={classe} onClick={() => setConfirmando(true)} aria-label={rotuloAria} title={rotuloAria} {...resto}>
        <Trash2 className="ico ico-p" aria-hidden="true" />{rotulo}
      </button>
    );
  }
  return (
    <div className="oc-confirma" role="group" aria-label="Confirmar">
      <p className="texto-p" role="status">{pergunta}</p>
      <div className="fila">
        <button type="button" className={"bt oc-perigo bt-pequeno"} onClick={sim} disabled={rodando} {...resto}>
          <Trash2 className="ico ico-p" aria-hidden="true" />{rodando ? "Apagando…" : "Sim, apagar"}
        </button>
        <button ref={nao} type="button" className="bt bt-fantasma bt-pequeno" disabled={rodando}
          onClick={() => { voltar.current = true; setConfirmando(false); }}>
          Não
        </button>
      </div>
    </div>
  );
}

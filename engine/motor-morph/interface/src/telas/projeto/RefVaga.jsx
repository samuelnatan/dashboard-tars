// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeftRight, AudioLines, ClipboardPaste, FileText, Link2, Trash2, Upload } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { ITEM, fmt, minutos } from "./comum.js";

// uma das 3 vagas de referência: cheia (texto) ou livre (colar, enviar, link)
export default function RefVaga({ i, texto, p, ocupado, aoAbrir, aoTirar }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [confirma, setConfirma] = useState(false);
  const arq = useRef(null);
  const cheia = texto.trim();
  const sobe = reduzir ? undefined : { y: -2 };

  const lerArquivo = ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    f.text().then(t => aoAbrir(t.slice(0, 120000), "texto")).catch(er => avisar("Não consegui ler o arquivo: " + er.message, "erro"));
  };

  if (cheia) {
    return (
      <motion.article variants={ITEM} whileHover={sobe} className="pp-vaga" aria-label={`Referência ${i + 1}`}>
        <div className="pp-vaga-cab">
          <span className="pp-vaga-num">{i + 1}</span>
          <span className="rotulo">Texto</span>
          <span className="selo selo-ok">pronta</span>
        </div>
        <h4 className="pp-vaga-titulo">{cheia.split("\n")[0].slice(0, 60)}</h4>
        <p className="pp-vaga-trecho">{cheia.slice(0, 400)}</p>
        <div className="pp-vaga-meta">
          <strong>{fmt(texto.length)} caracteres</strong><span>·</span><span>~{minutos(texto.length, p)} min, estimativa</span>
        </div>
        <div className="pp-vaga-pe">
          {confirma ? (
            <>
              <span className="texto-p" role="status">Tirar esta referência?</span>
              <button type="button" className="bt bt-pequeno" onClick={() => { setConfirma(false); aoTirar(); }} disabled={!!ocupado}>Sim, tirar</button>
              <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setConfirma(false)}>Não</button>
            </>
          ) : (
            <>
              <button type="button" className="bt bt-pequeno" onClick={() => aoAbrir(texto, "texto")} disabled={!!ocupado}>
                <ArrowLeftRight className="ico ico-p" />Trocar
              </button>
              <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setConfirma(true)} disabled={!!ocupado}>
                <Trash2 className="ico ico-p" />Tirar
              </button>
            </>
          )}
        </div>
      </motion.article>
    );
  }

  return (
    <motion.article variants={ITEM} className="pp-vaga livre" aria-label={`Referência ${i + 1}, vaga livre`}>
      <div className="pp-vaga-cab">
        <span className="pp-vaga-num">{i + 1}</span>
        <span className="rotulo">Vaga livre</span>
      </div>
      <div className="pp-vaga-vazia">
        <span className="vazio-ico"><FileText className="ico" /></span>
        <p className="texto-p">Cole um texto ou envie um arquivo .txt</p>
      </div>
      <div className="pp-opcoes">
        <button type="button" className="pp-opcao" onClick={() => aoAbrir("", "texto")} disabled={!!ocupado}>
          <ClipboardPaste className="ico" /><span>Colar texto</span>
        </button>
        <button type="button" className="pp-opcao" onClick={() => arq.current && arq.current.click()} disabled={!!ocupado}>
          <Upload className="ico" /><span>Enviar .txt ou .md</span>
        </button>
        <input ref={arq} type="file" accept=".txt,.md,.srt,text/plain" className="pp-oculto" tabIndex={-1} aria-hidden="true" onChange={lerArquivo} />
        <button type="button" className="pp-opcao" onClick={() => aoAbrir("", "link")} disabled={!!ocupado}>
          <Link2 className="ico" /><span>Link de vídeo</span>
        </button>
        <button type="button" className="pp-opcao em-breve" disabled aria-disabled="true" data-fn="nv_enviar_audio_ref">
          <AudioLines className="ico" /><span>Enviar áudio</span><span className="selo selo-breve">em breve</span>
        </button>
      </div>
    </motion.article>
  );
}

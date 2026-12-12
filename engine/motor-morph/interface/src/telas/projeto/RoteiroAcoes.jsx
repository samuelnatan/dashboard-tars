// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AlignLeft, ChevronDown, Columns2, FileText, GitCompare, Pencil, RefreshCw, Settings, Undo2 } from "lucide-react";

// ações do topo e o menu "Mais"
export default function RoteiroAcoes({ temRefs, editado, podeDesfazer, desligado, aoComparar, aoDesfazer, aoAbrir, aoEscreverDeNovo }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (ref.current && !ref.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => {
      if (ev.key !== "Escape") return;
      setAberto(false);
      const s = ref.current && ref.current.querySelector("summary");
      if (s) s.focus();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  const escolher = f => () => { setAberto(false); f(); };

  return (
    <div className="fila acoes">
      <button type="button" className="bt bt-pequeno" onClick={() => aoAbrir("skills")} disabled={desligado} data-fn="ro_configurar_skills">
        <Settings className="ico ico-p" />Configurar skills
      </button>
      <button type="button" className="bt bt-pequeno" onClick={aoComparar} disabled={!editado} data-fn="rv_comparar_versoes"
        title={editado ? "A versão salva ao lado da versão em edição" : "Ainda não há alterações para comparar"}>
        <GitCompare className="ico ico-p" />Comparar alterações
      </button>
      <button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoDesfazer} disabled={!podeDesfazer}>
        <Undo2 className="ico ico-p" />Desfazer
      </button>
      <details className="mais" ref={ref} open={aberto} onToggle={ev => setAberto(ev.currentTarget.open)}>
        <summary className="bt bt-pequeno" aria-label="Mais opções do roteiro">Mais <ChevronDown className="ico ico-p" /></summary>
        <div className="mais-menu" role="menu">
          <button type="button" className="mais-item" role="menuitem" onClick={escolher(aoEscreverDeNovo)} disabled={desligado} data-fn="rv_escrever_de_novo">
            <RefreshCw className="ico" /><span>Escrever de novo (usa IA)</span>
          </button>
          <button type="button" className="mais-item" role="menuitem" onClick={escolher(() => aoAbrir("colar"))} disabled={desligado} data-fn="nv_ja_tenho_texto">
            <FileText className="ico" /><span>Já tenho o texto</span>
          </button>
          <button type="button" className="mais-item" role="menuitem" onClick={escolher(() => aoAbrir("editar"))} disabled={desligado} data-fn="rv_editar">
            <Pencil className="ico" /><span>Editar o texto inteiro</span>
          </button>
          <button type="button" className="mais-item" role="menuitem" onClick={escolher(() => aoAbrir("lado"))} disabled={!temRefs}
            title={temRefs ? undefined : "Anexe uma referência primeiro"}>
            <Columns2 className="ico" /><span>Ver ao lado da referência</span>
          </button>
          <button type="button" className="mais-item" role="menuitem" disabled aria-disabled="true">
            <AlignLeft className="ico" /><span>Instruções salvas</span><span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="mais-item" role="menuitem" onClick={escolher(() => aoAbrir("minhas"))} disabled={desligado} data-fn="ro_minhas_skills">
            <Settings className="ico" /><span>Minhas skills</span>
          </button>
        </div>
      </details>
    </div>
  );
}

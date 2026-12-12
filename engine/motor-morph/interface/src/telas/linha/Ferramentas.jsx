// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Check, CircleDot, Redo2, RefreshCw, Save, Search, Undo2 } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import DoisToques from "./DoisToques.jsx";

// barra de ações da edição (alto da tela)
export default function Ferramentas({ id, e, ed, salvo, aoDesfazer, aoRefazer, aoSalvarVersao, aoGravar }) {
  return (
    <div className="lt-topo">
      <div className="ferramentas" role="toolbar" aria-label="Ações da edição">
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true" title="Procurar tudo · Ctrl K">
          <Search className="ico ico-p" />Procurar<span className="selo selo-breve">em breve</span>
        </button>
        <span className="separador" aria-hidden="true" />
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_desfazer" onClick={aoDesfazer} disabled={!e.pode_desfazer}
          title={e.pode_desfazer ? "Desfazer (Ctrl+Z)" : "Nada para desfazer"}><Undo2 className="ico ico-p" />Desfazer</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_desfazer" onClick={aoRefazer} disabled={!e.pode_refazer}
          title={e.pode_refazer ? "Refazer (Ctrl+Shift+Z)" : "Nada para refazer"}><Redo2 className="ico ico-p" />Refazer</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="li_versoes" onClick={aoSalvarVersao} title="Salvar versão (Ctrl+S)">
          <Save className="ico ico-p" />Salvar versão
        </button>
        <span className="salvo" role="status" aria-live="polite">
          {salvo ? <><Check className="ico ico-p" />salvo sozinho {salvo}</> : "grava sozinho a cada edição"}
        </span>
        <span className="separador" aria-hidden="true" />
        <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/p/" + U(id) + "/producao")}>Ver a Produção</a>
        <DoisToques className="bt bt-pequeno" data-fn="li_gravar" disabled={!ed} sim="Sim, gravar na placa"
          pergunta="Gravar o vídeo a partir desta linha do tempo? O MOTOR MORPH monta na placa de vídeo." aoConfirmar={aoGravar}
          title={ed ? "Monta o vídeo de novo a partir desta linha do tempo (motor do MOTOR MORPH na placa, AMF)" : "Edita depois da primeira montagem"}>
          <CircleDot className="ico ico-p" />Gravar o vídeo
        </DoisToques>
        <button type="button" className="bt bt-principal bt-pequeno" disabled aria-disabled="true" title="Só as partes alteradas são refeitas. O resto fica como está.">
          <RefreshCw className="ico ico-p" />Regravar só o que mudou<span className="selo selo-breve">em breve</span>
        </button>
      </div>
    </div>
  );
}

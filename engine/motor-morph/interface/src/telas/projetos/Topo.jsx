// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Archive, ChevronDown, CircleHelp, ListChecks, Plus, Smartphone, Video, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Menu from "./Menu.jsx";
import { fora } from "./dados.js";

const CHAVE = "motor_morph.faixa.videos";
const lerFaixa = () => { try { return localStorage.getItem(CHAVE) !== "fechada"; } catch { return true; } };

export default function Topo({ total, nFila, aoNovaPasta, arquivados, nArq, aoArquivados }) {
  const calmo = useReducedMotionConfig();
  const [faixa, setFaixa] = useState(lerFaixa);
  const [novo, setNovo] = useState(false);
  const btNovo = useRef(null);
  const mostrar = v => {
    setFaixa(v);
    try { localStorage.setItem(CHAVE, v ? "aberta" : "fechada"); } catch { /* sem armazenamento: vale só nesta visita */ }
  };
  const fecharNovo = volta => { setNovo(false); if (volta && btNovo.current) btNovo.current.focus(); };

  return (
    <>
      <header className="topo-tela">
        <div className="titulo-bloco">
          <h1 className="titulo-cursivo">Projetos</h1>
          <p className="contagem">{total} vídeo{total === 1 ? "" : "s"}</p>
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-controls="pj-faixa" aria-expanded={faixa}
            aria-label="O que esta tela faz" title="O que esta tela faz" onClick={() => mostrar(!faixa)}>
            <CircleHelp className="ico" />
          </button>
        </div>
        <div className="acoes-topo">
          <button type="button" className="bt bt-fantasma" aria-pressed={!!arquivados} onClick={aoArquivados} data-fn="aj_arquivar_projeto"
            title={arquivados ? "Voltar aos vídeos ativos" : "Mostrar só os vídeos arquivados"}>
            <Archive className="ico" />Arquivados{nArq > 0 && <span className="conta-bt">{nArq}</span>}
          </button>
          <a href={hrefDe("/fila")} className="bt bt-fantasma" data-fn="barra_fila">
            <ListChecks className="ico" />Fila e pendências{nFila > 0 && <span className="conta-bt">{nFila}</span>}
          </a>
          <button type="button" className="bt" onClick={aoNovaPasta} data-fn="barra_nova_pasta"><Plus className="ico" />Nova pasta</button>
          <div className="acoes">
            <button ref={btNovo} type="button" className="bt bt-principal" aria-haspopup="menu" aria-expanded={novo}
              onClick={() => setNovo(v => !v)} data-fn="barra_novo_video">
              <Plus className="ico" />Novo vídeo<ChevronDown className="ico ico-p" />
            </button>
            {novo && (
              <Menu rotulo="Novo vídeo" aoFechar={fecharNovo}>
                <a role="menuitem" href={hrefDe("/novo/longo")}>
                  <Video className="ico" /><span className="mi"><span>Vídeo longo</span><small>16:9 · documentário, ensaio, história</small></span>
                </a>
                {!fora("shorts") && (
                  <a role="menuitem" href={hrefDe("/shorts")}>
                    <Smartphone className="ico" /><span className="mi"><span>Shorts</span><small>9:16 · do zero ou cortes de um vídeo</small></span>
                  </a>
                )}
              </Menu>
            )}
          </div>
        </div>
      </header>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div key="faixa" id="pj-faixa" initial={calmo ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={calmo ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: 0.25 }} style={{ overflow: "hidden" }}>
            <div className="faixa" role="note">
              <CircleHelp className="ico" />
              <p><strong>O que esta tela faz:</strong> todos os seus vídeos, {fora("shorts") ? "longos" : "longos e Shorts"}, com o estado de cada um. Clique no nome para abrir; no ⋯ ficam pasta, renomear e excluir. Pastas só organizam (um canal, uma série): cada vídeo continua com a própria conversa, que começa do zero.</p>
              <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=cap-ajustes")}>Ver no guia</a>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => mostrar(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação">
                <X className="ico" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

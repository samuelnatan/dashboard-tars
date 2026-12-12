// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Download, Globe, RefreshCw } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { CASCATA, ITEM, seg } from "./comum.js";
import { arq, avisoNavegador, gerarIdioma, tempoTotal } from "./dadosEntrega.js";
import { Breve, Confirmar } from "./EntregaPecas.jsx";

const IDIOMAS = [["en", "inglês"], ["es", "espanhol"]];
const OUTROS = ["francês", "italiano", "alemão", "japonês"];

export default function EntregaIdiomas({ p, id, atualizar }) {
  const avisar = useAvisar();
  const prontos = p.idiomas_prontos || [], rodando = p.estado === "rodando", temVideo = !!p.video, animado = !!(p.entrada || {}).animado;
  const custo = "Usa a IA para traduzir, a voz e a placa de vídeo." + avisoNavegador(p);
  const gerar = async (k, n) => {
    try { await gerarIdioma(id, k); avisar(`Gerando a versão em ${n}: acompanhe na Fila.`); atualizar(); }
    catch (e) { avisar(e.message || String(e), "erro"); }
  };
  return (
    <div data-fn="en_outros_idiomas">
      <div className="en-aba-cab">
        <p className="texto-p">O mesmo vídeo com a voz, a legenda e os textos do motion no idioma. A mídia é a mesma: nada é buscado de novo.</p>
      </div>
      <motion.ul className="linhas" variants={CASCATA} initial="hidden" animate="show">
        <motion.li className="linha" variants={ITEM}>
          <span className="en-idioma-ico" aria-hidden="true"><Globe className="ico" /></span>
          <div className="linha-texto">
            <p className="linha-titulo">Português (Brasil)</p>
            <p className="linha-meta">{temVideo ? `Original · ${seg(tempoTotal(p))}` : "Original · ainda sem vídeo"}</p>
          </div>
          {temVideo && <span className="selo selo-ok">Pronto</span>}
        </motion.li>
        {IDIOMAS.map(([k, n]) => {
          const ok = prontos.includes(k);
          return (
            <motion.li key={k} className="linha" variants={ITEM}>
              <span className="en-idioma-ico" aria-hidden="true"><Globe className="ico" /></span>
              <div className="linha-texto">
                <p className="linha-titulo">{n[0].toUpperCase() + n.slice(1)}</p>
                <p className="linha-meta">{ok ? "Pronto" : "Ainda não gerado"}</p>
              </div>
              <div className="linha-fim">
                {ok ? (
                  <>
                    <a className="bt bt-pequeno" href={`${arq(id, `saida/video_final_${k}.mp4`)}?baixar=1`} download title={`Baixar a versão em ${n}`}>
                      <Download className="ico ico-p" />Baixar a versão em {n}
                    </a>
                    <Confirmar classe="bt bt-fantasma bt-pequeno" icone={<RefreshCw className="ico ico-p" />} rotulo="Gerar de novo"
                      sim={`Sim, gerar em ${n} de novo (IA, voz e placa)`} desligado={rodando} titulo={rodando ? "Espere a etapa atual terminar" : custo}
                      aoSim={() => gerar(k, n)} />
                  </>
                ) : (
                  <Confirmar classe="bt bt-pequeno" icone={<RefreshCw className="ico ico-p" />} rotulo={`Gerar em ${n}`}
                    sim={`Sim, gerar em ${n} (IA, voz e placa)`} desligado={!temVideo || rodando || animado}
                    titulo={animado ? "O vídeo 100% animado ainda não sai em outros idiomas" : !temVideo ? "Monte o vídeo primeiro (Produção)" : rodando ? "Espere a etapa atual terminar" : custo} aoSim={() => gerar(k, n)} />
                )}
              </div>
            </motion.li>
          );
        })}
      </motion.ul>
      <div className="fila en-gerar-idioma en-nota-aba">
        <label className="proj-oculto" htmlFor="en-outro-idioma">Gerar em outro idioma</label>
        <select id="en-outro-idioma" className="campo" disabled aria-disabled="true">
          {OUTROS.map(o => <option key={o}>Gerar em {o}</option>)}
        </select>
        <button type="button" className="bt" disabled aria-disabled="true">Gerar <Breve /></button>
      </div>
      <p className="texto-p en-nota-aba">Usa a IA (tradução), a voz e a placa de vídeo: cerca de metade do tempo do vídeo em português. Só para vídeo feito em blocos.</p>
    </div>
  );
}

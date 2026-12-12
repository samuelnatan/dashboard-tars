// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, Pause, Play, Trash2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import Blocos from "./Blocos.jsx";
import Cabeca from "./Cabeca.jsx";
import { fmt, useMovimento, useTocador, virgula } from "./comum.js";
import { audioJob, excluirHistorico, lerHistorico } from "./dados.js";

const nomeVoz = x => String(x.voz_nome || "voz não registrada").replace(/\s*\(Premium\)/i, " · Premium");

export default function Historico({ ir }) {
  const avisar = useAvisar();
  const m = useMovimento();
  const aoErroSom = useCallback(e => avisar(e.message, "erro"), [avisar]);
  const tocador = useTocador(aoErroSom);
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [confirma, setConfirma] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const [blocos, setBlocos] = useState(null);
  const carregar = useCallback(async () => {
    setErro("");
    try { setLista(await lerHistorico()); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const excluir = async id => {
    setOcupado(id);
    try { await excluirHistorico(id); setConfirma(null); await carregar(); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setOcupado(null); }
  };
  // o trabalho já começou no servidor: a aba Gerar mostra o andamento
  const aoRefazer = (id, t) => { setBlocos(null); ir(`/voz?job=${encodeURIComponent(id)}&t=${encodeURIComponent(t)}`); };
  return (
    <div className="vozes">
      <Cabeca aba="historico" subtitulo="Toda narração gerada nesta tela, com os blocos para refazer." />
      <section className="cartao historico" aria-label="Histórico de gerações" data-fn="vz_historico">
        <div className="cartao-cab">
          <span className="rotulo">Histórico de gerações{lista ? ` · ${fmt(lista.length)}` : ""}</span>
        </div>
        {erro && (
          <div className="erro-carga" role="alert">
            <span className="texto-p">Não deu para ler o histórico: {erro}</span>
            <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
          </div>
        )}
        {!erro && !lista && <p className="texto-p" role="status">Lendo o histórico…</p>}
        {lista && !lista.length && (
          <div className="vazio">
            <h3>Nada gerado ainda nesta tela.</h3>
            <p>Cole um texto na aba Gerar e clique em Gerar a narração. Cada geração aparece aqui.</p>
            <a className="bt bt-pequeno" href={hrefDe("/voz")}>Ir para Gerar</a>
          </div>
        )}
        {lista && lista.length > 0 && (
          <ul className="linhas">
            {lista.map((x, i) => {
              const k = "hist-" + x.id;
              const toca = tocador.chave === k;
              return (
                <motion.li key={x.id} className="linha" {...m.entra(i)}>
                  <button type="button" className="mini-play" disabled={!x.tem_audio} onClick={() => tocador.tocar(k, audioJob(x.id))}
                    aria-label={x.tem_audio ? (toca ? "Parar" : "Ouvir") : "O áudio não existe mais"} title={x.tem_audio ? (toca ? "Parar" : "Ouvir") : "O áudio não existe mais"}>
                    {toca ? <Pause className="ico" /> : <Play className="ico" />}
                  </button>
                  <div className="linha-texto">
                    <div className="linha-titulo">{String(x.texto || "").slice(0, 70)}</div>
                    <div className="linha-meta">{x.quando} · {virgula(x.duracao_s || 0)} s · {fmt(x.blocos_total || 1)} bloco(s) · {nomeVoz(x)}</div>
                  </div>
                  <div className="linha-fim">
                    {x.tem_audio && (
                      <a className="bt bt-pequeno bt-fantasma" href={audioJob(x.id)} download={`narracao_${x.id}.wav`}><Download className="ico ico-p" />Baixar</a>
                    )}
                    {x.tem_blocos && <button type="button" className="bt bt-pequeno" onClick={() => setBlocos(x.id)} data-fn="vz_blocos">Blocos</button>}
                    {confirma === x.id ? (
                      <>
                        <span className="texto-p">O áudio vai para a Lixeira.</span>
                        <button type="button" className="bt bt-pequeno" onClick={() => excluir(x.id)} disabled={ocupado === x.id}>{ocupado === x.id ? "Tirando…" : "Sim, tirar"}</button>
                        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirma(null)}>Não</button>
                      </>
                    ) : (
                      <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => setConfirma(x.id)}
                        aria-label="Tirar do histórico (o áudio vai para a Lixeira)" title="Tirar do histórico (o áudio vai para a Lixeira)">
                        <Trash2 className="ico ico-p" />
                      </button>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        )}
        <p className="texto-p historico-nota">Ficam as últimas 200. As narrações dos projetos ficam no histórico de cada projeto.</p>
      </section>
      <AnimatePresence>
        {blocos && (
          <Janela titulo="Blocos desta narração" aoFechar={() => setBlocos(null)} pe={<button type="button" className="bt" onClick={() => setBlocos(null)}>Fechar</button>}>
            <Blocos job={blocos} tocador={tocador} aoRefazer={aoRefazer} />
          </Janela>
        )}
      </AnimatePresence>
    </div>
  );
}

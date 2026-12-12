// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, FolderOpen, Info, Play, RefreshCw, Repeat, Search, Trash2, Upload } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { hrefDe } from "../../rota.js";
import { CASCATA, ITEM, seg } from "../projeto/comum.js";
import Chave from "./Chave.jsx";
import { CLIMAS, EXT_MUSICA, INTENS, importarMusica, num, pct, urlMusica } from "./dados.js";

const LICENCA = "As faixas da biblioteca e as importadas são suas: o MOTOR MORPH não confere a licença. Use só música que você tem direito de usar; o nome da faixa vai para os créditos.";

export default function Musica({ id, p, mus, mudarMus, musicas, musErro, recarregarMus, est, config, avisar }) {
  const reduzir = useReducedMotionConfig();
  const [busca, setBusca] = useState("");
  const [motivo, setMotivo] = useState(false);
  const [licenca, setLicenca] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [importando, setImportando] = useState(false);
  const player = useRef(null), arqs = useRef(null), pasta = useRef(null);
  const b = busca.trim().toLowerCase();
  const lista = (musicas || []).filter(f => (!b || String(f.nome || "").toLowerCase().includes(b)) && (!mus.clima || f.clima === mus.clima));
  const cfg = config && config.dados;
  const semPasta = !!cfg && "cfg_musicas" in cfg && !cfg.cfg_musicas;
  const textoMotivo = (est && est.busca_musica && est.busca_musica.motivo) || "Busca automática: 1 faixa nova do Incompetech por produção, se ligada logo abaixo.";
  const trans = { duration: reduzir ? 0 : 0.25 };

  const ouvir = c => {
    const el = player.current;
    if (!el) return;
    el.src = urlMusica(c);
    el.play().catch(() => avisar("Não deu para tocar esta faixa.", "erro"));
  };
  const trocar = () => { const i = lista.findIndex(f => f.caminho === mus.musica); mudarMus({ musica: lista[(i + 1) % lista.length].caminho, ligada: true }); };
  const importar = async ev => {
    const fs = [...ev.target.files].filter(f => EXT_MUSICA.test(f.name));
    ev.target.value = "";
    if (!fs.length) { avisar("Nenhum arquivo de áudio (mp3, wav, m4a, ogg, flac) escolhido.", "erro"); return; }
    setImportando(true);
    const erros = [];
    // várias faixas ou uma pasta inteira: importa uma por uma e escolhe a primeira
    for (const f of fs) {
      try { const j = await importarMusica(id, f); if (f === fs[0]) mudarMus({ musica: j.caminho, ligada: true }); }
      catch (e) { erros.push(`${f.name}: ${e.message}`); }
    }
    await recarregarMus();
    setImportando(false);
    if (erros.length) avisar(erros.join(" · "), "erro"); else avisar(fs.length > 1 ? `${fs.length} faixas importadas.` : "Faixa importada.");
  };
  const opcoes = [["reduzir_na_fala", "Reduzir a música durante a fala", "A trilha recua para a narração ficar clara."],
    ["sobe_nas_pausas", "Subir a música nas pausas", "Aumenta o volume nos momentos sem fala."],
    ["primeiro_minuto", "Mais alta no primeiro minuto", "Começa um pouco mais presente e respeita a inteligibilidade da voz."],
    ["destacar_momentos", "Destacar momentos-chave", "Aumenta levemente a trilha em momentos importantes."]];

  return (
    <section className={"cartao" + (mus.ligada ? "" : " au-sem-musica")} aria-labelledby="au-mus-tit" data-fn="so_musica_video">
      <div className="cartao-cab au-quebra">
        <div className="au-grupo">
          <h2 className="titulo-secao" id="au-mus-tit">Música de fundo</h2>
          <span className="texto-p reticencias">Sua biblioteca e as faixas que você importar</span>
        </div>
        <Chave ligada={mus.ligada} aoMudar={v => mudarMus({ ligada: v })} rotulo="Música de fundo" />
      </div>
      {!mus.ligada && <p className="au-aviso-musica" role="status"><Info className="ico ico-p" />Sem música de fundo: o vídeo sai sem trilha</p>}

      <div className="au-presenca">
        <span className="au-presenca-rotulo" id="au-pres-rot">Presença da trilha</span>
        <input type="range" className="au-volume" min={-40} max={-6} step={1} value={mus.musica_db} style={{ "--v": pct(mus.musica_db, -40, -6) }}
          aria-labelledby="au-pres-rot" onChange={ev => mudarMus({ musica_db: +ev.target.value })} />
        <output className="au-vol-valor">{mus.musica_db} dB</output>
      </div>
      <LayoutGroup id="au-intens">
        <div className="segmentos seg-anim au-intens" role="radiogroup" aria-label="Intensidade da trilha">
          {INTENS.map(([k, n, db]) => {
            const on = mus.musica_db === db;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} className={on ? "ativo" : ""} onClick={() => mudarMus({ musica_db: db })}>
                {on && <motion.span layoutId="au-intens-pilula" className="seg-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                {n}
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      <form className="au-busca" role="search" onSubmit={ev => { ev.preventDefault(); setMotivo(true); }}>
        <input className="campo" type="search" value={busca} onChange={ev => setBusca(ev.target.value)}
          aria-label="Buscar faixas na sua biblioteca pelo nome" placeholder="Buscar faixas na sua biblioteca" />
        <button type="submit" className="bt" title="Filtra a sua biblioteca e mostra como anda a busca automática" data-fn="so_musica_video">
          <Search className="ico ico-p" />Buscar música
        </button>
      </form>
      {motivo && <p className="au-pend" role="status">{textoMotivo}</p>}
      <div className="au-ajustes">
        <label className="au-campo"><span>Clima da trilha</span>
          <select className="campo" value={mus.clima} onChange={ev => mudarMus({ clima: ev.target.value })}>
            <option value="">Automático (pelo estilo do vídeo)</option>
            {CLIMAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select></label>
        <div className="au-opcao">
          <span><strong>Buscar faixa nova na internet</strong><span className="texto-p">A cada produção, baixa 1 faixa nova desse clima (Incompetech, CC BY 4.0) e usa. Vale quando nenhuma faixa está escolhida abaixo.</span></span>
          <Chave ligada={mus.buscar_nova} aoMudar={v => mudarMus({ buscar_nova: v })} rotulo="Buscar faixa nova na internet" />
        </div>
      </div>

      {musErro && !musicas ? (
        <div className="au-pend" role="alert">
          <p>Não deu para ler a biblioteca de músicas: {musErro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregarMus}><RefreshCw className="ico ico-p" />Tentar de novo</button>
        </div>
      ) : !musicas ? (
        <p className="texto-p" role="status">Carregando a biblioteca…</p>
      ) : lista.length ? (
        <motion.ul className="linhas au-encaixe" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show" aria-label="Faixas da biblioteca">
          {lista.map(f => (
            <motion.li key={f.caminho} variants={ITEM} className="linha">
              <button type="button" className="bt bt-icone bt-pequeno" aria-label={`Ouvir ${f.nome}`} title="Ouvir" onClick={() => ouvir(f.caminho)}><Play className="ico ico-p" /></button>
              <div className="linha-texto"><p className="linha-titulo">{f.nome}</p><p className="linha-meta">{seg(f.duracao)} · {f.origem}</p></div>
              <div className="linha-fim">
                <span className="selo selo-atraso" title="Confira se pode usar no seu canal"><Info className="ico ico-p" />Licença a conferir</span>
                {mus.musica === f.caminho ? <span className="selo">em uso</span>
                  : <button type="button" className="bt bt-pequeno" onClick={() => mudarMus({ musica: f.caminho, ligada: true })}>Usar</button>}
              </div>
            </motion.li>
          ))}
        </motion.ul>
      ) : (
        <div className="vazio au-vazio"><p>{musicas.length ? "Nenhuma faixa com esse nome ou clima." : "Nenhuma faixa: importe uma ou configure a pasta de músicas."}</p></div>
      )}
      <audio ref={player} hidden />

      <div className="au-pe">
        <button type="button" className="bt bt-pequeno" onClick={() => arqs.current && arqs.current.click()} disabled={importando}>
          <Upload className="ico ico-p" />{importando ? "Importando…" : "Importar faixas"}
        </button>
        <button type="button" className="bt bt-pequeno" onClick={() => pasta.current && pasta.current.click()} disabled={importando}><FolderOpen className="ico ico-p" />Importar pasta</button>
        <button type="button" className="bt bt-pequeno" onClick={trocar} disabled={lista.length < 2}><Repeat className="ico ico-p" />Trocar faixa</button>
        <button type="button" className="bt bt-pequeno" onClick={() => mudarMus({ musica: null })} disabled={!mus.musica}
          title="Tira a faixa do projeto (o arquivo continua na biblioteca)"><Trash2 className="ico ico-p" />Tirar a faixa</button>
        <button type="button" className="bt bt-pequeno" onClick={() => setLicenca(true)} data-fn="so_musica_video"><Info className="ico ico-p" />Licença a conferir</button>
        <a className="au-link-p au-empurra" href={hrefDe("/conexoes")}><FolderOpen className="ico ico-p" />Suas músicas · Trocar a pasta</a>
        <input ref={arqs} type="file" accept="audio/*" multiple hidden onChange={importar} aria-label="Faixas para importar" />
        <input ref={pasta} type="file" webkitdirectory="" hidden onChange={importar} aria-label="Pasta de músicas para importar" />
      </div>
      {semPasta && <p className="texto-p au-nota">Sem pasta de músicas configurada. Faixas importadas aparecem aqui.</p>}

      <div className="au-painel">
        <button type="button" className="au-painel-bt" aria-expanded={aberto} aria-controls="au-comp" onClick={() => setAberto(!aberto)}>
          <span>Comportamento da música</span><ChevronDown className="ico ico-p" />
        </button>
        <AnimatePresence initial={false}>
          {aberto && (
            <motion.div key="comp" id="au-comp" className="au-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={trans}>
              <div className="au-painel-corpo">
                {opcoes.map(([k, t, d]) => (
                  <div key={k} className="au-opcao">
                    <span><strong>{t}</strong><span className="texto-p">{d}</span></span>
                    <Chave ligada={mus[k]} aoMudar={v => mudarMus({ [k]: v })} rotulo={t} />
                  </div>
                ))}
                {mus.destacar_momentos && <p className="au-pend">Pendente: o mixador da placa ainda não sobe a trilha nos momentos-chave. A escolha fica salva e nada é simulado.</p>}
                {[["entrada_s", "Entrada suave"], ["saida_s", "Saída suave"]].map(([k, t]) => (
                  <div key={k} className="au-presenca">
                    <span className="au-presenca-rotulo">{t}</span>
                    <input type="range" className="au-volume" min={0} max={10} step={0.5} value={mus[k]} style={{ "--v": pct(mus[k], 0, 10) }}
                      aria-label={t} onChange={ev => mudarMus({ [k]: +ev.target.value })} />
                    <output className="au-vol-valor">{num(mus[k])} s</output>
                  </div>
                ))}
                <p className="texto-p">Evita que a música comece ou termine de forma abrupta.</p>
                {(p.entrada || {}).cortar_silencios !== false && <p className="au-pend">Com corte de silêncios, algumas pausas ficam curtas para subir a música.</p>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {licenca && (
          <Janela key="lic" titulo="Licença a conferir" aoFechar={() => setLicenca(false)}
            pe={<button type="button" className="bt" onClick={() => setLicenca(false)}>Entendi</button>}>
            <p>{LICENCA}</p>
          </Janela>
        )}
      </AnimatePresence>
    </section>
  );
}

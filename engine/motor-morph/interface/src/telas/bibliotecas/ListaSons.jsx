// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AudioWaveform, Ellipsis, FolderOpen, Info, Pause, Play, Plus, Video } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { numero, tempo } from "./dados.js";

const OUVIR_EFEITO = "Ouvir (a 1ª vez cria o som na placa de vídeo, alguns segundos)";

function detalhes(it) {
  if (it.tipo === "efeito") return [["Uso", it.uso || "—"], ["Volume", it.nivel || "—"], ["Na placa", "A 1ª vez que você ouve, ele é criado na placa de vídeo e fica guardado"]];
  if (it.tipo === "seu") return [["Fonte", it.fonte || "não informada"], ["Licença", it.licenca || "a conferir"], ["Na placa", "Arquivo seu: não usa a placa"]];
  return [["Origem", it.origem || "—"], ["Clima", it.clima || "—"], ["Arquivo", it.caminho || "—"]];
}

function Licenca({ it }) {
  if (it.tipo === "efeito") return <span className="selo">da Motor MORPH</span>;
  if (it.tipo === "musica") return <span className="selo selo-ok">sua</span>;
  return it.licenca
    ? <span className="selo selo-ok sn-lic" title={it.licenca}>{it.licenca}</span>
    : <span className="selo selo-atraso">Licença a conferir</span>;
}

function Etiquetas({ it }) {
  if (it.tipo === "efeito") return <>{it.nivel && <span className="selo">{it.nivel}</span>}{it.uso && <span className="texto-p reticencias" title={it.uso}>{it.uso}</span>}</>;
  if (it.tipo === "musica") return <>{it.clima && <span className="selo">{it.clima}</span>}{it.origem && <span className="selo selo-breve">{it.origem}</span>}</>;
  return it.fonte ? <span className="texto-p reticencias" title={it.fonte}>{it.fonte}</span> : null;
}

// as barrinhas só se mexem enquanto a pessoa está ouvindo
function Ondas({ tocando, reduzir }) {
  const mexe = tocando && !reduzir;
  return (
    <span className="sn-ondas" aria-hidden="true">
      {[40, 90, 60].map((h, i) => (
        <motion.i key={i} initial={false} animate={mexe ? { height: ["30%", "100%", "30%"] } : { height: h + "%" }}
          transition={mexe ? { duration: 1, repeat: Infinity, ease: "easeInOut", delay: i * 0.35 } : { duration: 0.2 }} />
      ))}
    </span>
  );
}

function Linha({ it, i, t, aberto, aoAbrir, aoUsar, reduzir }) {
  const atual = !!t.atual && t.atual.chave === it.chave;
  const tocando = atual && t.tocando;
  const criando = t.criando === it.chave;
  const rotulo = criando ? "Criando o som na placa de vídeo" : tocando ? "Pausar" : it.tipo === "efeito" ? OUVIR_EFEITO : "Ouvir";
  const cls = "linha sn-faixa" + (atual ? " atual" : "") + (criando ? " criando" : "");
  return (
    <motion.div className="sn-item" initial={reduzir ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: reduzir ? 0 : Math.min(i, 15) * 0.04 }}>
      <div className={cls}>
        <button type="button" className="sn-tocar" onClick={() => t.tocar(it)} disabled={!!t.criando} aria-busy={criando}
          aria-label={`${rotulo}: ${it.nome}`} title={rotulo} data-fn="so_ouvir">
          {tocando ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}
        </button>
        <div className="linha-texto">
          <p className="linha-titulo">{atual && <Ondas tocando={tocando} reduzir={reduzir} />}<span>{it.nome}</span></p>
          <p className="linha-meta">{criando ? <span className="sn-nova">Criando na placa de vídeo…</span> : it.meta}</p>
        </div>
        <div className="sn-etiquetas sn-col-et"><Etiquetas it={it} /></div>
        <span className="sn-duracao" title={it.tipo === "musica" ? undefined : "Duração ainda não disponível"}>{it.tipo === "musica" ? tempo(it.duracao) : "—"}</span>
        <span className="sn-col-lic"><Licenca it={it} /></span>
        <div className="sn-acoes">
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => aoAbrir(it.chave)} aria-expanded={aberto}
            aria-label={`Mais sobre ${it.nome}`} title="Mais opções">
            <Ellipsis className="ico ico-p" />
          </button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div className="sn-det-caixa" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="sn-detalhes">
              {detalhes(it).map(([r, v]) => (
                <div className="sn-det-item" key={r}><span className="rotulo">{r}</span><span title={v}>{v}</span></div>
              ))}
              {it.tipo === "seu" ? (
                <button type="button" className="bt bt-pequeno" onClick={() => aoUsar(it)}><Video className="ico ico-p" />Usar num projeto</button>
              ) : (
                <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Escolher como música de fundo ou efeito de um vídeo">
                  <Video className="ico ico-p" />Usar num vídeo<span className="selo selo-breve">em breve</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Vazio({ aba, filtrando, aoLimpar, aoAdicionar }) {
  if (filtrando) return (
    <div className="vazio"><span className="vazio-ico"><AudioWaveform className="ico" /></span><h3>Nenhum som com esse filtro</h3>
      <p>Tente outro clima ou limpe a busca.</p><button type="button" className="bt bt-pequeno" onClick={aoLimpar}>Limpar filtro</button></div>
  );
  if (aba === "musicas") return (
    <div className="vazio"><span className="vazio-ico"><FolderOpen className="ico" /></span><h3>Nenhuma música ainda</h3>
      <p>Escolha a sua pasta de músicas em Ajustes.</p><a className="bt bt-pequeno" href={hrefDe("/ajustes")}>Trocar a pasta em Ajustes</a></div>
  );
  if (aba === "seus") return (
    <div className="vazio"><span className="vazio-ico"><Plus className="ico" /></span><h3>Nenhum som seu ainda</h3>
      <p>Adicione um arquivo com a fonte e a licença: ele aparece aqui.</p><button type="button" className="bt bt-pequeno" onClick={aoAdicionar}>Adicionar um som seu</button></div>
  );
  return (
    <div className="vazio"><span className="vazio-ico"><AudioWaveform className="ico" /></span><h3>Nenhum efeito na biblioteca</h3>
      <p>Os efeitos que a Motor MORPH cria aparecem aqui. Se a lista continuar vazia, abra Ajustes e confira a instalação.</p></div>
  );
}

export default function ListaSons({ aba, itens, total, nome, filtrando, aoLimpar, t, aberto, aoAbrir, aoUsar, aoAdicionar, pasta, pastaErro, aoLerPasta }) {
  const reduzir = useReducedMotionConfig();
  return (
    <section className="sn-lista" aria-label="Biblioteca de sons" data-fn="so_biblioteca">
      {aba === "efeitos" && (
        <div className="sn-pasta">
          <Info className="ico ico-p" />
          <span className="sn-caminho">Como entram: quem escolhe é <strong>a Motor MORPH, cena por cena</strong>, na <strong>etapa de áudio de cada projeto</strong>; o volume é <strong>o nível de cada efeito, ao lado</strong>.</span>
        </div>
      )}
      {aba === "musicas" && (
        <div className="sn-pasta" data-fn="so_musicas">
          <FolderOpen className="ico ico-p" />
          <span className="sn-caminho">
            {pastaErro ? <>Não deu para ler a pasta escolhida.</>
              : pasta == null ? <>Lendo a pasta de músicas…</>
              : pasta ? <>Suas músicas vêm da pasta <strong title={pasta}>{pasta}</strong> · {numero(total)} faixas da sua pasta e dos projetos</>
              : <>Pasta: <strong>não escolhida (escolha em Ajustes)</strong> · {numero(total)} faixas importadas nos projetos</>}
          </span>
          {pastaErro && aoLerPasta && <button type="button" className="bt bt-pequeno" onClick={aoLerPasta}>Tentar de novo</button>}
          <a href={hrefDe("/ajustes")}>Trocar a pasta em Ajustes</a>
        </div>
      )}
      {itens.length > 0 && (
        <div className="sn-faixa sn-cab" aria-hidden="true">
          <span /><span>Nome</span><span className="sn-col-et">Detalhes</span><span>Duração</span><span>Licença</span><span />
        </div>
      )}
      <div className="sn-linhas" role="tabpanel">
        {itens.map((it, i) => (
          <Linha key={it.chave} it={it} i={i} t={t} aberto={aberto === it.chave} aoAbrir={aoAbrir} aoUsar={aoUsar} reduzir={reduzir} />
        ))}
      </div>
      {!itens.length && <Vazio aba={aba} filtrando={filtrando} aoLimpar={aoLimpar} aoAdicionar={aoAdicionar} />}
      {itens.length > 0 && (
        <div className="sn-pe"><span className="texto-p" role="status" aria-live="polite">Mostrando {numero(itens.length)} de {numero(total)} {nome}</span></div>
      )}
    </section>
  );
}

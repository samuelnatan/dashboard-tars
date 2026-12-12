// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Check, Pause, Play, Search } from "lucide-react";
import { useState } from "react";
import { hrefDe } from "../../rota.js";
import { CASCATA, ITEM } from "./comum.js";
import { amostraDe, inicial, ordenarVozes } from "./dadosVoz.js";
import { PRECO_GOOGLE } from "../conexoes/AvisoGoogle.jsx";

function LinhaVoz({ nome, meta, url, on, tocando, aoOuvir, ocupado, chave, aoUsar }) {
  return (
    <motion.li variants={ITEM} className={"linha voz-linha" + (on ? " on" : "")}>
      <span className="voz-bola" aria-hidden="true">{inicial(nome)}</span>
      <div className="linha-texto"><p className="linha-titulo">{nome}</p>{meta && <p className="linha-meta">{meta}</p>}</div>
      <div className="linha-fim">
        {url && (
          <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label={`Ouvir ${nome}`} title={`Ouvir ${nome}`}
            aria-pressed={tocando === url} onClick={() => aoOuvir(url)}>
            {tocando === url ? <Pause className="ico ico-p" /> : <Play className="ico ico-p" />}
          </button>
        )}
        {on ? <span className="selo selo-ok"><Check className="ico" />Escolhida</span>
          : aoUsar && <button type="button" className="bt bt-pequeno" disabled={!!ocupado} onClick={aoUsar}>{ocupado === chave ? "Gravando…" : "Usar"}</button>}
      </div>
    </motion.li>
  );
}

// biblioteca local de vozes com amostra (motores da placa e Fish Audio)
export function ListaBiblioteca({ e, bib, busca, aoBusca, aoRecarregar, tocando, aoOuvir, ocupado, aoUsar }) {
  const vozes = bib ? bib.vozes : [], favs = bib ? bib.favs : [];
  const [todas, setTodas] = useState(false);
  const { lista, total, escolhida, fora } = ordenarVozes(e, vozes, favs, busca, todas);
  const verTodas = !busca.trim() && (todas || total > lista.length);
  return (
    <div className="voz-lista">
      <div className="busca">
        <Search className="ico ico-p voz-lupa" aria-hidden="true" />
        <input className="campo" type="search" value={busca} onChange={ev => aoBusca(ev.target.value)}
          placeholder={`procurar entre ${vozes.length.toLocaleString("pt-BR")} vozes`} aria-label="Procurar voz" />
      </div>
      {bib && bib.erro && (
        <div className="voz-nota erro" role="alert">
          <p>Vozes indisponíveis: {bib.erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={aoRecarregar}>Tentar de novo</button>
        </div>
      )}
      <motion.ul className="linhas encaixe" variants={CASCATA} initial="hidden" animate="show">
        {fora && <LinhaVoz key="fora" nome={(e.voz_painel || {}).voz_nome || escolhida} meta={`escolhida antes · ${(e.voz_cfg || {}).origem || ""}`} on />}
        {lista.map(v => (
          <LinhaVoz key={v.id} nome={v.name} url={amostraDe(v.id)} on={v.id === escolhida} tocando={tocando} aoOuvir={aoOuvir}
            ocupado={ocupado} chave={"voz:" + v.id} aoUsar={() => aoUsar(v)}
            meta={`${favs.includes(v.id) ? "★ favorita · " : ""}${v.language || ""}${v.description ? " · " + String(v.description).slice(0, 60) : ""}`} />
        ))}
      </motion.ul>
      {verTodas && (
        <button type="button" className="bt bt-pequeno bt-fantasma" data-fn="voz_projeto_ver_todas" onClick={() => setTodas(!todas)}>
          {todas ? "Ver menos" : `Ver todas as ${total} vozes`}
        </button>
      )}
      {!bib && <p className="voz-nota" role="status">carregando as vozes…</p>}
      {bib && !bib.erro && !lista.length && (
        <p className="voz-nota">{busca.trim() ? "Nenhuma voz com esse nome. Tente outra palavra." : "Nenhuma voz com amostra na biblioteca ainda. Clone uma voz nova logo abaixo."}</p>
      )}
    </div>
  );
}

// as 30 vozes prontas do Gemini (falam o idioma do roteiro): sem amostra para ouvir, porque cada amostra gastaria a cota grátis
export function ListaGemini({ e, gemini, aoRecarregar, ocupado, aoUsar }) {
  if (!gemini) return <p className="voz-nota" role="status">carregando as vozes do Gemini…</p>;
  if (gemini.erro) {
    return (
      <div className="voz-nota erro" role="alert">
        <p>{gemini.erro} <a className="link-p" href={hrefDe("/conexoes")}>Abrir Conexões</a></p>
        <button type="button" className="bt bt-pequeno" onClick={aoRecarregar}>Tentar de novo</button>
      </div>
    );
  }
  const atual = (e.voz_gemini || {}).id;
  return (
    <motion.ul className="linhas encaixe voz-lista" variants={CASCATA} initial="hidden" animate="show">
      {(gemini.vozes || []).map(v => (
        <LinhaVoz key={v.id} nome={v.nome} meta="voz pronta do Google · fala o idioma do roteiro" url=""
          on={v.id === atual} ocupado={ocupado} chave={"ge:" + v.id} aoUsar={() => aoUsar(v)} />
      ))}
    </motion.ul>
  );
}

// vozes do Google em português do Brasil (Chirp 3 HD primeiro): sem amostra para ouvir, porque cada amostra gastaria cota
export function ListaGoogle({ e, google, aoRecarregar, ocupado, aoUsar }) {
  if (!google) return <p className="voz-nota" role="status">carregando as vozes do Google…</p>;
  if (google.erro) {
    return (
      <div className="voz-nota erro" role="alert">
        <p>{google.erro} <a className="link-p" href={hrefDe("/conexoes")}>Abrir Conexões</a></p>
        <button type="button" className="bt bt-pequeno" onClick={aoRecarregar}>Tentar de novo</button>
      </div>
    );
  }
  const atual = (e.voz_google || {}).id, vozes = google.vozes || [];
  if (!vozes.length) return <p className="voz-nota">O Google não mostrou nenhuma voz em português do Brasil. Tente de novo mais tarde.</p>;
  const preco = f => PRECO_GOOGLE[f] && `US$ ${PRECO_GOOGLE[f]} por milhão de caracteres`;
  // o idioma é texto livre ("Português (Brasil)", "pt-BR"...): Portugal também ganha o aviso, porque as vozes daqui são do Brasil
  const idioma = e.idioma || "Português (Brasil)";
  const doBrasil = /brasil|pt[-_]br/i.test(idioma) || /^\s*(portugu[eê]s|pt)\s*$/i.test(idioma);
  return (
    <>
      {!doBrasil && (
        <p className="voz-nota erro" role="alert">Este roteiro está em {idioma.charAt(0).toLowerCase() + idioma.slice(1)}, e as vozes do Google daqui falam português do Brasil: a narração sairia com sotaque brasileiro. Para outro idioma, use uma voz da biblioteca.</p>
      )}
      <motion.ul className="linhas encaixe voz-lista" variants={CASCATA} initial="hidden" animate="show">
        {vozes.map(v => (
          <LinhaVoz key={v.id} nome={v.nome} meta={[v.nome.startsWith(v.familia) ? "" : v.familia, v.detalhes, preco(v.familia)].filter(Boolean).join(" · ")} url=""
            on={v.id === atual} ocupado={ocupado} chave={"go:" + v.id} aoUsar={() => aoUsar(v)} />
        ))}
      </motion.ul>
    </>
  );
}

// vozes da conta da ElevenLabs: só aparecem quando esse motor está na tela
export function ListaEleven({ e, eleven, aoRecarregar, tocando, aoOuvir, ocupado, aoUsar }) {
  if (!eleven) return <p className="voz-nota" role="status">carregando as vozes da sua conta…</p>;
  if (eleven.erro) {
    return (
      <div className="voz-nota erro" role="alert">
        <p>{eleven.erro} <a className="link-p" href={hrefDe("/conexoes")}>Abrir Conexões</a></p>
        <button type="button" className="bt bt-pequeno" onClick={aoRecarregar}>Tentar de novo</button>
      </div>
    );
  }
  const atual = (e.voz_eleven || {}).id, vozes = eleven.vozes || [];
  if (!vozes.length) return <p className="voz-nota">Nenhuma voz na sua conta da ElevenLabs. Crie uma na sua conta e volte aqui.</p>;
  return (
    <motion.ul className="linhas encaixe voz-lista" variants={CASCATA} initial="hidden" animate="show">
      {vozes.map(v => (
        <LinhaVoz key={v.id} nome={v.nome} meta={[v.categoria, v.detalhes].filter(Boolean).join(" · ")} url={v.amostra || ""}
          on={v.id === atual} tocando={tocando} aoOuvir={aoOuvir} ocupado={ocupado} chave={"el:" + v.id} aoUsar={() => aoUsar(v)} />
      ))}
    </motion.ul>
  );
}

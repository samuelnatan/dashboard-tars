// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import Janela from "../../casco/Janela.jsx";
import BarraTopo from "./BarraTopo.jsx";
import Chamados from "./Chamados.jsx";
import Diario from "./Diario.jsx";
import PeFechar from "./PeFechar.jsx";
import FichaCasa from "./FichaCasa.jsx";
import FichaRua from "./FichaRua.jsx";
import Lista from "./Lista.jsx";
import Mapa from "./Mapa.jsx";
import PainelMoradoras from "./PainelMoradoras.jsx";
import Ruas from "./Ruas.jsx";
import { ArrowLeft, Ellipsis, Maximize, Minimize, Plus } from "lucide-react";
import { useReinado } from "./dados.js";
import "../../estilo/cidade.css";

const ENTRA = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } };
const ABAS = [["mapa", "Mapa", "Mapa"], ["lista", "Lista do Reinado", "Lista"], ["painel", "Painel das moradoras", "Moradoras"]]; // chave, nome, nome curto (telas estreitas)
const ABA_PADRAO = "mapa";

const pedirTelaCheia = () => {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) { try { el.requestFullscreen()?.catch?.(() => {}); } catch { /* o navegador recusou: a Cidade segue ocupando a janela */ } }
};
const sairTelaCheia = () => { if (document.fullscreenElement && document.exitFullscreen) { try { document.exitFullscreen()?.catch?.(() => {}); } catch { /* já saiu */ } } };

// Reinado Motor MORPH: a cidade que mostra o estado real da produção. Abre por /nova#/cidade (a entrada é o botão Cidade do painel).
export default function Cidade({ query, ir }) {
  const { dados, erro, idade_s, recarregar } = useReinado();
  const [janela, setJanela] = useState(null);
  const pedida = query.get("aba");
  const aba = ABAS.some(([k]) => k === pedida) ? pedida : ABA_PADRAO;
  const fechar = () => setJanela(null);
  const [cheia, setCheia] = useState(!!document.fullscreenElement);
  const [mais, setMais] = useState(false); // o painel "Mais" abre por cima do mapa
  const [slotZoom, setSlotZoom] = useState(null); // onde o Mapa põe os botões de zoom (na barra do topo)
  const [slotMais, setSlotMais] = useState(null); // e a legenda e a dica (no painel Mais)
  const [slotAvisos, setSlotAvisos] = useState(null); // e os avisos do mapa (nas faixas, abaixo da barra: atrás dela ficariam escondidos)
  // a Cidade ocupa a janela inteira (a classe no body esconde o painel e a moldura do Studio, ver base-v2.css) e pede a tela cheia do
  // navegador: chegando pelo botão Cidade do menu o clique ainda vale como gesto; se o navegador recusar, nada quebra. Ao sair, devolve tudo.
  useEffect(() => {
    document.body.classList.add("cidade-cheia");
    pedirTelaCheia();
    const mudou = () => setCheia(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", mudou);
    return () => { document.body.classList.remove("cidade-cheia"); document.removeEventListener("fullscreenchange", mudou); sairTelaCheia(); };
  }, []);
  const alternarCheia = () => (document.fullscreenElement ? sairTelaCheia() : pedirTelaCheia());
  const botoesBase = (
    <>
      <button type="button" className="bt bt-pequeno" onClick={() => ir("/")} aria-label="Voltar ao Studio" title="Voltar ao Studio"><ArrowLeft className="ico ico-p" aria-hidden="true" /><span className="ci-txt-b">Voltar ao Studio</span></button>
      <button type="button" className="bt bt-pequeno" onClick={alternarCheia} aria-pressed={cheia} data-fn="ci_tela_cheia" aria-label={cheia ? "Sair da tela cheia" : "Tela cheia"} title={cheia ? "Sair da tela cheia" : "Tela cheia"}>
        {cheia ? <Minimize className="ico ico-p" aria-hidden="true" /> : <Maximize className="ico ico-p" aria-hidden="true" />}<span className="ci-txt-b">{cheia ? "Sair da tela cheia" : "Tela cheia"}</span>
      </button>
    </>
  );
  const verFicha = useCallback((rua, c) => setJanela({ tipo: "casa", rua, casa: c.casa }), []);
  const guardarRua = useCallback(rua => setJanela({ tipo: "ruas", guardar: rua }), []); // a janela Ruas abre já na confirmação
  const irPara = k => { setMais(false); ir("/cidade?aba=" + k); };
  const verAvulsos = () => { irPara("lista"); setTimeout(() => document.getElementById("ci-avulsos")?.scrollIntoView({ block: "start" }), 150); };
  const teclas = ev => {
    const i = ABAS.findIndex(([k]) => k === aba);
    const j = ev.key === "ArrowRight" ? (i + 1) % ABAS.length : ev.key === "ArrowLeft" ? (i + ABAS.length - 1) % ABAS.length : -1;
    if (j < 0) return;
    ev.preventDefault();
    irPara(ABAS[j][0]);
    requestAnimationFrame(() => document.getElementById("ci-aba-" + ABAS[j][0])?.focus());
  };

  if (!dados) {
    return (
      <div className="conteudo ci-tela">
        <div className="ci-barra-fina">{botoesBase}<h1 className="ci-titulo-fino">Reinado Motor MORPH</h1></div>
        <div className="ci-painel-rolagem">
          {erro
            ? <div className="ci-faixa ci-faixa-aviso" role="alert"><p>Não deu para ler o Reinado: {erro}</p><button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button></div>
            : <p className="texto-p" role="status">Lendo o Reinado…</p>}
        </div>
      </div>
    );
  }
  const s = dados.sinal || {};
  // a conta do botão Chamados: quantos são graves e quantos esperam o dono
  const conta = [s.algo_errado > 0 && `${s.algo_errado} ${s.algo_errado === 1 ? "grave" : "graves"}`, s.esperando_voce > 0 && `${s.esperando_voce} esperando você`].filter(Boolean).join(" e ");
  const vazio = !(dados.ruas || []).length && !((dados.avulsos && dados.avulsos.total) || 0);
  const noMapa = aba === "mapa" && !vazio;
  const faixas = (
    <>
      {erro && (
        <div className="ci-faixa ci-faixa-aviso" role="alert">
          <span>Dados de {idade_s === null ? "antes" : `há ${idade_s} s`}: não deu para atualizar ({erro})</span>
          <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
        </div>
      )}
      <BarraTopo dados={dados} recarregar={recarregar} />
    </>
  );
  return (
    <div className="conteudo ci-tela">
      <div className="ci-barra-fina">
        {botoesBase}
        <h1 className="ci-titulo-fino" data-fn="ci_cidade_free">Reinado Motor MORPH</h1>
        <BarraTopo dados={dados} parte="selos" aoChamados={() => setJanela({ tipo: "chamados" })} aoLista={() => irPara("lista")} />
        <button type="button" className="bt bt-pequeno" onClick={() => setJanela({ tipo: "chamados" })} data-fn="ci_chamar_no_imprevisto" title={conta || "Ver os chamados"}>
          Chamados ({(dados.chamados || []).length})
        </button>
        <div className="ci-abas" role="tablist" aria-label="Visões do Reinado" onKeyDown={teclas}>
          {ABAS.map(([k, nome, curto]) => (
            <button key={k} id={"ci-aba-" + k} type="button" role="tab" aria-selected={aba === k} aria-controls="ci-painel" tabIndex={aba === k ? 0 : -1}
              className={aba === k ? "ci-aba ci-aba-ativa" : "ci-aba"} onClick={() => irPara(k)} aria-label={nome}><span className="ci-longo">{nome}</span><span className="ci-curto">{curto}</span></button>
          ))}
        </div>
        <div className="ci-zoom-slot" ref={setSlotZoom} />
        <button type="button" className="bt bt-pequeno" aria-expanded={mais} aria-controls="ci-mais" onClick={() => setMais(v => !v)} title="Mais opções: Ruas (canais: criar, renomear, tirar do mapa ou apagar), Diário do dia, legenda e ajuda"><Ellipsis className="ico ico-p" aria-hidden="true" />Mais</button>
      </div>
      {mais && (
        <div id="ci-mais" className="ci-mais" role="region" aria-label="Mais opções da Cidade" onKeyDown={ev => { if (ev.key === "Escape") setMais(false); }}>
          <p className="subtitulo">Cada rua é um canal, cada casa é uma etapa da produção, cada moradora é o rosto de uma etapa.</p>
          <div className="ci-acoes">
            <button type="button" className="bt bt-pequeno" onClick={() => { setMais(false); setJanela({ tipo: "ruas" }); }}>Ruas (canais)</button>
            <button type="button" className="bt bt-pequeno" onClick={() => { setMais(false); setJanela({ tipo: "diario" }); }}>Diário do dia</button>
          </div>
          {(dados.chamados || []).length > 0 && conta && <p className="texto-p">Chamados: {conta}</p>}
          <BarraTopo dados={dados} recarregar={recarregar} parte="mais" />
          {noMapa && <div ref={setSlotMais} />}
          <p className="texto-p ci-embreve">Em breve: aviso do Windows quando você estiver fora desta tela.</p>
        </div>
      )}
      {noMapa && <div className="ci-faixas">{faixas}<div ref={setSlotAvisos} className="ci-slot" /></div>}
      <div id="ci-painel" className={noMapa ? "ci-painel ci-painel-mapa" : "ci-painel ci-painel-rolagem"} role="tabpanel" aria-labelledby={"ci-aba-" + aba}>
        {!noMapa && faixas}
        {vazio && (
          <div role="status" className="ci-obras">
            <p className="vazio">Nenhuma rua ainda.</p>
            <p className="texto-p">Cada rua é um canal e cada casa é uma etapa da produção. Os vídeos que você fizer aparecem aqui.</p>
            <button type="button" className="bt" onClick={() => setJanela({ tipo: "ruas" })}><Plus className="ico ico-p" aria-hidden="true" />Nova rua (novo canal)</button>
          </div>
        )}
        {aba === "lista" && <Lista dados={dados} aoFicha={verFicha} aoGuardar={guardarRua} />}
        {aba === "mapa" && !vazio && <Mapa dados={dados} recarregar={recarregar} aoFicha={verFicha} aoGuardar={guardarRua} aoNovaRua={() => setJanela({ tipo: "ruas" })} aoAvulsos={verAvulsos} slotZoom={slotZoom} slotMais={slotMais} slotAvisos={slotAvisos} />}
        {aba === "painel" && <PainelMoradoras dados={dados} aoFicha={verFicha} />}
      </div>
      {janela && janela.tipo === "chamados" && (
        <Janela titulo="Chamados" aoFechar={fechar} pe={<PeFechar aoFechar={fechar} />}>
          <Chamados chamados={dados.chamados} esquecidos={dados.esquecidos} />
        </Janela>
      )}
      {janela && janela.tipo === "casa" && <FichaCasa rua={janela.rua} casa={janela.casa} aoFechar={fechar} />}
      {janela && janela.tipo === "ruas" && <Ruas key={janela.guardar ? "guardar-" + janela.guardar.id : "ruas"} dados={dados} guardar={janela.guardar} recarregar={recarregar} aoFechar={fechar} aoVerRua={r => setJanela({ tipo: "rua", rua: r })} />}
      {janela && janela.tipo === "rua" && <FichaRua rua={janela.rua} recarregar={recarregar} aoFechar={fechar} />}
      {janela && janela.tipo === "diario" && <Diario dados={dados} aoFechar={fechar} />}
    </div>
  );
}

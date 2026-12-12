// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { History, Plug } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { Erro } from "../fila/comuns.jsx";
import { Topo } from "../fila/Topo.jsx";
import { haQuanto, lerNavegador, verificarExtensao } from "../fila/dados.js";
import GiOpcoes from "./GiOpcoes.jsx";
import GiPedir from "./GiPedir.jsx";
import GiProduzidos from "./GiProduzidos.jsx";
import { VIVA_SEG, lerTela } from "./dados.js";
import "../../estilo/fila.css";
import "../../estilo/geracao_ia.css";

const SUB = "O que você pediu pelo MOTOR MORPH e a extensão gerou em cada site: a imagem, o prompt e a pasta. E as configurações do site, controladas por aqui.";

function Situacao({ nav }) {
  const ext = nav.extensao || {};
  // o navegador pode ter carregado a extensão de outra pasta (aí "recarregar" não traz a versão nova): a conferência diz qual
  const [verif, setVerif] = useState(null);
  useEffect(() => { verificarExtensao().then(setVerif).catch(() => {}); }, [ext.versao]);
  const viva = !!ext.vista && Date.now() / 1000 - ext.vista < VIVA_SEG;
  const texto = viva ? "conectada" : ext.vista ? `sem sinal ${haQuanto(ext.vista)}` : "ainda não falou com o MOTOR MORPH";
  const velha = !!ext.vista && !!ext.versao_pasta && ext.versao !== ext.versao_pasta;
  // a extensão conta o motivo dela (ex.: falta abrir um projeto no site); o aviso geral do servidor não conta
  const motivo = ext.painel?.fase === "parado" && ext.painel.erro;
  const pausa = motivo ? "a extensão parou" : nav.verificacao ? nav.verificacao : nav.pausado ? "pausada por você" : "";
  return (
    <section className="cartao" aria-label="Situação da extensão" data-fn="gi_situacao">
      <div className="cartao-cab">
        <h2 className="titulo-secao">Situação</h2>
        <span className={viva ? "selo selo-ok" : "selo selo-atraso"} role="status"><span className={viva ? "ponto" : "ponto atraso"} />{texto}</span>
      </div>
      <div className="pilha">
        <dl className="fl-dados">
          {velha
            ? <div><dt>Versão da extensão</dt><dd className="fl-at">{ext.versao || "antiga"} no navegador, {ext.versao_pasta} na pasta: clique na seta de recarregar no cartão da extensão</dd></div>
            : <div><dt>Versão da extensão</dt><dd>{ext.versao || "não informada"} (pasta: {ext.versao_pasta || "não informada"})</dd></div>}
          <div><dt>Aceite do risco</dt><dd className={nav.aceite ? "fl-ok" : "fl-at"}>{nav.aceite ? "sim" : <>falta aceitar. <a href={hrefDe("/navegador")}>Aceitar na tela Geração no navegador</a></>}</dd></div>
          <div><dt>Pausa</dt><dd className={pausa ? "fl-at" : "fl-ok"}>{pausa || "sem pausa"}</dd></div>
        </dl>
        {motivo && <p className="texto-p fl-at" role="status">A extensão parou: {motivo}{nav.verificacao ? " O botão Iniciar fica no painel dela, no navegador." : ""}</p>}
        {verif && verif.estado !== "ok" && <p className="texto-p fl-at" role="status">{verif.resumo}</p>}
        <div className="fila">
          <a className={viva ? "bt bt-fantasma bt-pequeno" : "bt bt-principal bt-pequeno"} href={hrefDe("/navegador")}><Plug className="ico ico-p" />{viva ? "Ver a conexão" : "Conectar a extensão"}</a>
          <a className="bt bt-pequeno" href={hrefDe("/fila/historico")}><History className="ico ico-p" />Histórico</a>
        </div>
      </div>
    </section>
  );
}

export default function GeracaoIA() {
  const [nav, setNav] = useState(null);
  const [tela, setTela] = useState(null);
  const [erro, setErro] = useState("");
  const visto = useRef("");
  const ler = useCallback(async () => {
    try {
      const [n, t] = await Promise.all([lerNavegador(), lerTela()]);
      const chave = JSON.stringify([n, t]);
      if (chave !== visto.current) { visto.current = chave; setNav(n); setTela(t); } // sem mudança, sem redesenhar
      setErro("");
    } catch (x) { setErro(x.message || String(x)); }
  }, []);
  useEffect(() => {
    ler();
    const t = setInterval(() => { if (!document.hidden) ler(); }, 10000);
    return () => clearInterval(t);
  }, [ler]);

  return (
    <div className="conteudo fl-tela">
      <Topo titulo="Geração de IA" selo={<span className="selo">pela extensão</span>} sub={SUB} semSino faixa="Mostra o que você pediu pelo MOTOR MORPH e a extensão gerou em cada site, com a imagem, o prompt e a pasta, e deixa mudar as configurações do site por aqui." />
      {erro && <Erro texto="Não deu para ler a Geração de IA" msg={erro} aoTentar={ler} />}
      {!tela ? (!erro && <p className="texto-p" role="status">Lendo a Geração de IA…</p>) : (
        <>
          <Situacao nav={nav} />
          <GiPedir tela={tela} aceite={!!nav.aceite} viva={!!(nav.extensao || {}).vista && Date.now() / 1000 - nav.extensao.vista < VIVA_SEG} aoMudar={ler} />
          <GiOpcoes tela={tela} aoMudar={ler} />
          <GiProduzidos tela={tela} />
        </>
      )}
    </div>
  );
}

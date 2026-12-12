// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Eye, RefreshCw, Search } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { ETAPA_NOME, fmt, seg } from "./comum.js";
import { SEM_BLOCOS, aprovado, arq, comBlocos, fazendoAgora, pendBloco, st } from "./dadosProducao.js";
import { DoisToques } from "./PdPecas.jsx";

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// as duas regras do Flow na mídia (informativas): lê o estado uma vez, ao abrir a dobra. Ainda não conferido no Flow de verdade.
function LinhasFlow() {
  const [nav, setNav] = useState(null);
  useEffect(() => { api("/api/navegador").then(setNav).catch(() => setNav("erro")); }, []);
  const lido = nav && nav !== "erro", f = (lido && nav.flow) || {}, viva = lido && nav.extensao && nav.extensao.vista && Date.now() / 1000 - nav.extensao.vista < 90;
  const selo = (ligado, txt) => <span className={ligado ? "selo selo-ok" : "selo selo-breve"}>{lido ? txt : "lendo…"}</span>;
  return (
    <>
      <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="pr_marca_dagua_versao_flow">
        Tem marca d'água: versão do Flow (nunca com rosto de pessoa real)
        {selo(!!f.login_ok_em, f.login_ok_em ? "login conferido" : "falta conferir o login do Flow")}</button>
      <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="pr_teto_de_banco_vira_flow"
        title={`Até ${f.teto_por_video ?? 0} por bloco, só com a extensão conectada; sem ela nada muda. Ainda não conferido no Flow de verdade.`}>
        Passou do teto de banco: gerar no Flow
        {selo(!!f.teto_por_video && viva, !f.teto_por_video ? "desligado" : viva ? `ligado · até ${f.teto_por_video} por bloco` : `até ${f.teto_por_video} por bloco, falta a extensão conectada`)}</button>
      <p className="texto-p">Ainda não conferido no Flow de verdade. Sem a extensão conectada, nada muda na produção.</p>
    </>
  );
}

// revisor visual do bloco: passo a passo mostra cada plano recusado; automático só o resumo (ele já refaz sozinho)
export function RevisaoVisual({ id, p, b, k, decidir, ocupado, aoRefazer }) {
  const r = b.revisao, pend = pendBloco(p, k), auto = !!p.automatico;
  if (!r && !pend.length) return null;
  const mot = Object.entries((r && r.motivos) || {}), ref = (r && r.refeitos) || 0, folhas = (r && r.folhas) || [];
  const sc = ((r && r.sem_conferir) || []).length;  // plano sem veredito do revisor: não é aprovado nem recusado
  const veredito = [mot.length && `⚠ recusou ${mot.length} plano(s)`, sc && `⚠ ${sc} plano(s) sem conferir: o revisor não deu veredito`].filter(Boolean).join(" · ") || "⚠ não conseguiu revisar este bloco";
  return (
    <div className="pd-rev" data-fn="pr_revisor_visual">
      <span className="rotulo">Revisor visual</span>
      {r && (
        <p data-fn="pr_revisor_sem_resposta_nao_aprova"><b className={r.aprovado ? "pd-ok" : "pd-at"}>{r.aprovado ? "✓ aprovou todos os planos" : veredito}</b>
          {ref ? <span className="texto-p"> · {ref} plano(s) refeito(s)</span> : null}</p>
      )}
      {!auto && mot.length > 0 && <ul>{mot.map(([n, ps]) => <li key={n}><b>Plano {n}:</b> {[].concat(ps).join("; ")}</li>)}</ul>}
      {pend.length > 0 && (
        <ul className="pd-at">{pend.map((a, i) => <li key={i}>{a.codigo === "REVISOR_VISUAL_FALHOU" ? "O revisor não conseguiu revisar" : "Pendência"}: {a.mensagem}</li>)}</ul>
      )}
      {folhas.length > 0 && (
        <div className="pd-folhas">
          {folhas.map((f, i) => {
            const u = String(f).startsWith("/arquivo/") ? f : arq(id, f);
            return <a key={i} href={u} target="_blank" rel="noopener noreferrer" title="Abrir a folha inteira"><img src={u} alt="Folha do revisor visual" loading="lazy" /></a>;
          })}
        </div>
      )}
      {!auto && decidir && r && !r.aprovado && mot.length > 0 && (
        <DoisToques className="bt bt-pequeno" sim={`Sim, refazer (${mot.length})`} aviso="Usa a placa de vídeo e a IA." disabled={ocupado === "planos"} aoConfirmar={aoRefazer}>
          <RefreshCw className="ico ico-p" />Refazer estes planos ({mot.length})
        </DoisToques>
      )}
    </div>
  );
}

export default function PdBloco({ id, p, B, k, aoSel, player, ocupado, aoAprovar, aoRefazer, aoCorrigir, aoPlanos }) {
  const reduzir = useReducedMotionConfig();
  const [midia, setMidia] = useState(true);
  const rod = p.estado === "rodando", montada = st(p, "montagem") === "ok", anim = !!(p.entrada || {}).animado;
  const bs = comBlocos(B) ? B.blocos : null;
  const linha = hrefDe("/p/" + U(id) + "/linha");
  let cab, corpo;

  if (bs) {
    const b = bs[k], decidir = b.estado === "pronto" && !b.decisao;
    const rot = decidir ? "Esperando você" : b.decisao === "aprovado" ? "Aprovado por você" : b.decisao === "automatico" ? "Aprovado sozinho"
      : b.decisao === "reprovado" ? "Vai ser refeito" : b.estado === "produzindo" ? "Agora" : b.estado === "falhou" ? "Parou" : "Na fila";
    const est = b.estado === "produzindo" ? "produzindo" : b.estado === "pronto" ? (decidir ? "prévia pronta" : "montado") : b.estado === "falhou" ? "parou" : "na fila";
    cab = (
      <>
        <div><span className="rotulo">{rot}</span><h2 className="titulo-secao">Bloco {k + 1} de {bs.length} · {est}</h2></div>
        <div className="fila">
          <button type="button" className="bt bt-icone bt-pequeno" aria-label="Bloco anterior" title="Bloco anterior" disabled={k <= 0} onClick={() => aoSel(k - 1)}><ChevronLeft className="ico ico-p" /></button>
          <button type="button" className="bt bt-icone bt-pequeno" aria-label="Próximo bloco" title="Próximo bloco" disabled={k >= bs.length - 1} onClick={() => aoSel(k + 1)}><ChevronRight className="ico ico-p" /></button>
        </div>
      </>
    );
    corpo = (
      <div className="pd-insp">
        <p className="pd-mono">{seg(b._ini)} → {seg(b._ini + b._dur)} · {b.duracao ? "" : "~"}{seg(b._dur)} · {fmt(b.caracteres)} car.
          {b.segundos ? ` · feito em ${seg(b.segundos)}` : ""}{b.tentativas ? ` · refeito ${b.tentativas}×` : ""}</p>
        {b.erro && <p className="pd-at" role="alert">{b.erro}</p>}
        <dl className="pd-dados">
          <div><dt>Já montado</dt><dd className="pd-ok">{bs.filter(aprovado).length} de {bs.length} blocos</dd></div>
          {fazendoAgora(p, B) && <div data-fn="pr_andamento_do_bloco"><dt>Fazendo agora</dt><dd>{fazendoAgora(p, B)}</dd></div>}
          <div><dt>Começou</dt><dd>{b.inicio || "—"}</dd></div>
        </dl>
        <RevisaoVisual id={id} p={p} b={b} k={k} decidir={decidir} ocupado={ocupado} aoRefazer={aoPlanos} />
        <div className="fila pd-decide">
          <button type="button" className="bt bt-pequeno bt-fantasma" data-fn="pr_refazer_trecho" disabled={b.estado !== "pronto"}
            title={b.estado === "pronto" ? "Reprova o bloco e refaz a partir de uma etapa" : "O bloco precisa ter a prévia pronta"} onClick={aoRefazer}>
            <RefreshCw className="ico ico-p" />Refazer um trecho</button>
          <button type="button" className="bt bt-pequeno" data-fn="pr_aprovar_bloco" disabled={!decidir || ocupado === "aprovar"}
            title={decidir ? undefined : "Só um bloco com prévia pronta, ainda sem decisão"} onClick={() => aoAprovar(false)}><Check className="ico ico-p" />Aprovar o bloco</button>
          <button type="button" className="bt bt-pequeno bt-principal" data-fn="pr_aprovar_bloco" disabled={!decidir || ocupado === "aprovar"}
            title={decidir ? undefined : "Só um bloco com prévia pronta, ainda sem decisão"} onClick={() => aoAprovar(true)}><ChevronRight className="ico ico-p" />Aprovar e avançar</button>
        </div>
        {B.modo === "manual" && <p className="texto-p">ou mude o jeito de produzir para “100% automático”, ao lado</p>}
      </div>
    );
  } else {
    const rot = rod ? "Agora" : p.estado === "falhou" ? "Parou" : p.estado === "pronto" ? "Pronto" : "Esperando você";
    cab = <div><span className="rotulo">{rot}</span><h2 className="titulo-secao">{rod ? cap(ETAPA_NOME[p.etapa_atual] || "produzindo") + " em andamento" : anim ? "Vídeo 100% animado" : "Produção inteira"}</h2></div>;
    corpo = anim ? (
      <div className="pd-insp">
        <p className="texto-p">A IA escreve as cenas em código, um trecho da narração por vez, e o programa confere cada trecho. Depois o vídeo inteiro é gravado na placa de vídeo. Aqui não há blocos nem cenas para aprovar.</p>
      </div>
    ) : (
      <div className="pd-insp">
        <p className="texto-p">Aprovar bloco a bloco: {SEM_BLOCOS.toLowerCase()}.</p>
        <div className="fila pd-decide">
          <button type="button" className="bt bt-pequeno" data-fn="pr_refazer_trecho" disabled={!montada || rod}
            title="Depois da montagem: corrige uma cena apontada pela revisão" onClick={aoCorrigir}><RefreshCw className="ico ico-p" />Refazer um trecho</button>
          <button type="button" className="bt bt-pequeno" data-fn="pr_aprovar_bloco" disabled aria-disabled="true" title={SEM_BLOCOS}>
            <ChevronRight className="ico ico-p" />Aprovar e avançar</button>
        </div>
      </div>
    );
  }

  return (
    <section className="cartao" aria-label="Vídeo e bloco">
      <div className="pd-cab">{cab}</div>
      {player}
      {corpo}
      {!anim && <div className="pd-midia">
        <button type="button" className="pd-dobra-bt" aria-expanded={midia} aria-controls="pd-midia-corpo" onClick={() => setMidia(!midia)}>
          <Search className="ico ico-p" />Mídia das cenas e busca<ChevronDown className="ico ico-p pd-seta" />
        </button>
        <AnimatePresence initial={false}>
          {midia && (
            <motion.div key="midia" id="pd-midia-corpo" className="pd-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
              <div className="pd-midia-corpo">
                <p className="texto-p">Trocar a mídia de uma cena: use “Trocar uma cena” lá em cima ou clique na cena da linha do tempo. Na Produção, Retomar refaz só as cenas trocadas.</p>
                <div className="fila">
                  <a className="bt bt-pequeno" href={linha} data-fn="pr_buscar_materiais" title="Busca, confere e renderiza só as alteradas"><Search className="ico ico-p" />Buscar materiais (na linha do tempo)</a>
                  <a className="bt bt-pequeno bt-fantasma" href={linha} data-fn="pr_modo_busca" title="Rápido (vai direto aos termos) ou Padrão (planeja o que mostrar)">Modo de busca</a>
                  <a className="bt bt-pequeno bt-fantasma" href={linha} data-fn="pr_criterios_cena" title="O que precisa aparecer: objeto, época, lugar e fontes">Critérios de busca</a>
                  <a className="bt bt-pequeno bt-fantasma" href={linha} data-fn="pr_previa_cena" title="Renderiza na placa só o que mudou"><Eye className="ico ico-p" />Gerar prévia desta cena</a>
                </div>
                <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="pr_ordem_da_reserva_de_midia">
                  Ordem quando falta material: Real, depois outros canais, depois gerada. Nunca foto de outro lugar.<span className="selo selo-breve">em breve</span></button>
                <LinhasFlow />
                <button type="button" className="pd-breve" disabled aria-disabled="true" data-fn="pr_trocar_uma_peca_do_video">
                  Regravar só uma peça do vídeo e encaixar no lugar<span className="selo selo-breve">em breve</span></button>
                {/* já existe: Cenas › Buscar e a aba de mídia da linha do tempo mostram o que o juiz viu (li_trocar_midia_tela) */}
                <a className="bt bt-pequeno bt-fantasma" href={linha}><Eye className="ico ico-p" />O que a IA viu em cada opção (na linha do tempo)</a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>}
    </section>
  );
}

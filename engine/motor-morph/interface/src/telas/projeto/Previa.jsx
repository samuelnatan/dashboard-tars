// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check, RefreshCw } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { U, useProjeto } from "../../projeto.js";
import { hrefDe } from "../../rota.js";
import { CASCATA, ITEM, seg, useNomesEstilo } from "./comum.js";
import { PREVIA_S, aprovarBloco, arq, ligarAuto, navegador, reprovarBloco, situacaoPrevia, useBlocos } from "./dadosProducao.js";
import PdPlayer from "./PdPlayer.jsx";
import { RevisaoVisual } from "./PdBloco.jsx";
import { DoisToques, SemProjeto } from "./PdPecas.jsx";
import { JanelaRefazer } from "./PdJanelas.jsx";
import "../../estilo/projeto-producao.css";

const TOM = { ok: "selo selo-ok", r: "selo selo-atraso" };

// prévia de 10 s: os primeiros 10 s do bloco 1 da produção em blocos, antes de montar o resto
export default function Previa({ params, fila, ir }) {
  const id = params.id;
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const nomes = useNomesEstilo(true);
  const { p, erro, recarregar } = useProjeto(id);
  const { B, recarregar: recBlocos } = useBlocos(id, p);
  const [janela, setJanela] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const videoRef = useRef(null);

  if (!p) return <SemProjeto erro={erro} aoTentar={recarregar} />;

  const e = p.entrada || {};
  const T = (p.voz && p.voz.duracao) || (p.roteiro ? (p.roteiro.caracteres || 0) / (p.cpm || 900) * 60 : 0);
  const b = B && B.ligado && B.blocos.length ? B.blocos[0] : null;
  const pronta = !!(b && b.estado === "pronto" && b.video && !b.decisao);
  const [tom, sit] = situacaoPrevia(p, B, b, pronta);
  const rec = b && b.revisao && !b.revisao.aprovado ? Object.keys(b.revisao.motivos || {}).length : 0;
  const sc = b && b.revisao ? (b.revisao.sem_conferir || []).length : 0;  // a IA do revisor não respondeu
  const leg = (e.legenda || "palavra") !== "nenhuma";
  const producao = hrefDe("/p/" + U(id) + "/producao");
  const itens = [["Voz real", "os primeiros 10 s da narração", pronta], ["Cenas", "no material escolhido", pronta],
    ["Motion", nomes[(e.motion || {}).estilo] || "o estilo do projeto", pronta], ["Legenda", leg ? "o estilo escolhido" : "sem legenda", pronta && leg],
    ["Música e efeitos", "entram na montagem final", false]];

  const tudo = () => Promise.all([recarregar(), recBlocos(), fila && fila.recarregar ? fila.recarregar() : null]);
  const fazer = async (nome, fn) => {
    setOcupado(nome);
    try { await fn(); } catch (er) { avisar(er.message || String(er), "erro"); } finally { setOcupado(""); }
  };
  const aprovar = () => fazer("aprovar", async () => {
    await aprovarBloco(id, 1);
    await ligarAuto(id, true);  // os outros blocos e a montagem seguem sozinhos
    avisar("Prévia aprovada: o resto do vídeo é feito e montado sozinho.");
    await tudo();
    ir("/p/" + U(id) + "/producao");
  });
  const refazer = desde => fazer("refazer", async () => {
    await reprovarBloco(id, 1, { desde });
    setJanela(false);
    avisar("Gerando outra prévia do bloco 1.");
    await tudo();
  });
  const planos = () => fazer("planos", async () => {
    avisar("Pedindo para refazer os planos recusados do bloco 1…");
    const r = await reprovarBloco(id, 1, { planos: true });
    avisar(`Refazendo os planos recusados do bloco 1${r.retomou ? "; a produção seguiu" : ""}.`);
    await tudo();
  });

  return (
    <Projeto p={p} id={id} etapa="previa" recarregar={recarregar}>
      <div className="pd-tela">
        <div className="pd-abas-linha">
          <LayoutGroup id="pd-previa-abas">
            <nav className="abas aba-desliza pd-abas" aria-label="Partes da prévia">
              <button type="button" className="aba ativo" aria-current="page">
                Prévia<motion.span layoutId="pd-aba-risco" className="aba-risco" aria-hidden="true" />
              </button>
              <a className="aba" href={hrefDe("/p/" + U(id) + "/direcao")} title="Abre a Direção do projeto, onde fica o storyboard" data-fn="pr_storyboard_tela">Storyboard</a>
              <a className="aba" href={hrefDe("/p/" + U(id) + "/audio")} title="Abre Áudio e legenda do projeto" data-fn="pr_legendas_tela">Legendas</a>
            </nav>
          </LayoutGroup>
          <a className="texto-p" href={producao}>Trocar a mídia: na Produção</a>
        </div>

        <section id="pd-ap-previa" aria-label="Prévia" className="pd-previa-grade">
          <div className="cartao">
            <div className="pd-cab">
              <div><span className="rotulo">Antes de montar tudo</span><h2 className="titulo-secao">Prévia de 10 segundos</h2></div>
              <span className={TOM[tom] || "selo"} role="status" aria-live="polite">{sit}</span>
            </div>
            <PdPlayer videoRef={videoRef} src={pronta ? arq(id, b.video) + `#t=0,${PREVIA_S}` : null} tag={`prévia · 00:00 → 00:${PREVIA_S}`}
              msg={pronta ? "" : sit} T={PREVIA_S} soBloco />
            <div className="fila pd-decide">
              <DoisToques className="bt bt-principal" data-fn="pr_previa_10s" disabled={!pronta || ocupado === "aprovar"} title={pronta ? undefined : sit}
                sim={rec || sc ? "Sim, aprovar assim mesmo" : "Sim, aprovar e montar"} aoConfirmar={aprovar}
                aviso={rec ? `O revisor recusou ${rec} plano(s) do bloco 1${sc ? ` e deixou ${sc} sem conferir` : ""} (depois dos 10 s da prévia). Aprovar e montar assim mesmo?`
                  : sc ? `O revisor não deu veredito para ${sc} plano(s) do bloco 1. Aprovar e montar assim mesmo?` : "O resto do vídeo é feito e montado sozinho, na placa de vídeo."}>
                <Check className="ico ico-p" />Aprovar e montar o vídeo inteiro
              </DoisToques>
              <button type="button" className="bt" data-fn="pr_previa_10s" disabled={!pronta || ocupado === "refazer"} title={pronta ? undefined : sit}
                onClick={() => setJanela(true)}><RefreshCw className="ico ico-p" />Ajustar e gerar outra prévia</button>
            </div>
            {b && b.revisao && <RevisaoVisual id={id} p={p} b={b} k={0} decidir={pronta} ocupado={ocupado} aoRefazer={planos} />}
            <p className="texto-p pd-nota">A prévia é o começo do bloco 1 (cerca de 1 min de fala). Ele fica pronto inteiro e entra no vídeo final: nada é jogado fora. Não gostou de algo? Diga na conversa (“legenda menor”, “menos zoom”) e peça outra prévia.</p>
            <div className="fila">
              <a className="bt bt-pequeno" href={producao}>Ir para a produção</a>
              {!b && B && B.ligado && <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(id) + "/voz")}>Gerar na etapa Voz</a>}
            </div>
          </div>

          <div className="pd-lado">
            <section className="cartao compacto" aria-label="O que tem nesta prévia">
              <div className="cartao-cab"><span className="rotulo">O que tem nesta prévia</span></div>
              <motion.ul className="pd-itens" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
                {itens.map(([n, s, ok]) => (
                  <motion.li key={n} variants={ITEM} className="pd-lista-item">
                    <div><b>{n}</b><small>{s}</small></div>
                    <span className={ok ? "selo selo-ok" : "selo"}>{ok ? "✓" : "—"}</span>
                  </motion.li>
                ))}
              </motion.ul>
            </section>
            <section className="cartao compacto" aria-label="Se aprovar">
              <div className="cartao-cab"><span className="rotulo">Se aprovar</span></div>
              <dl className="pd-dados">
                <div><dt>Vídeo inteiro</dt><dd>{T ? `${p.voz ? "" : "~"}${seg(T)}` : "—"}</dd></div>
                <div><dt>Blocos que faltam</dt><dd>{B && B.ligado ? Math.max(0, B.blocos.length - 1) : "—"}</dd></div>
                <div><dt>Daí em diante</dt><dd>100% automático</dd></div>
              </dl>
            </section>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {janela && <JanelaRefazer key="outra" titulo="Outra prévia" botao="Gerar outra prévia" semMontagem ocupado={ocupado === "refazer"}
          texto={"Só o bloco 1 é refeito, a partir da etapa escolhida, e para de novo para você ver. Usa a placa de vídeo e a IA." + navegador(p) + " Diga o ajuste na conversa antes, se quiser."}
          aoFechar={() => setJanela(false)} aoConfirmar={refazer} />}
      </AnimatePresence>
    </Projeto>
  );
}

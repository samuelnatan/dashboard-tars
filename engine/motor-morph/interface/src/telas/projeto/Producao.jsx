// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { BookOpen, Check, Coins, Copy, Eye, Film, Layers, Map as Mapa, Pause, Play, ScrollText, Sparkles, Upload, Zap } from "lucide-react";
import Projeto from "../../casco/Projeto.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar, U, useProjeto } from "../../projeto.js";
import { hrefDe } from "../../rota.js";
import { estaFora } from "../../dados.js";
import { aprovado, aprovarBloco, aprovarStoryboard, arq, blocoParaVer, comBlocos, lerEfeitos, lerMinis, ligarAuto, navegador, pausar,
  montarVideo, refazerAnimado, reprovarBloco, retomar, revisar, selInicial, st, total, useBlocos } from "./dadosProducao.js";
import PdEtapas from "./PdEtapas.jsx";
import RoteiroCapricho from "./RoteiroCapricho.jsx";
import PdBloco from "./PdBloco.jsx";
import PdLado from "./PdLado.jsx";
import PdLinha from "./PdLinha.jsx";
import PdPlayer from "./PdPlayer.jsx";
import { DoisToques, ItemMenu, MenuMais, SemProjeto } from "./PdPecas.jsx";
import { JanelaCorrigir, JanelaRefazer, JanelaRetomar, JanelaTrocar } from "./PdJanelas.jsx";
import "../../estilo/projeto-producao.css";

const FORA_TECLAS = "input,textarea,select,[contenteditable],[role=slider],[role=radiogroup],[role=tablist],[role=menu]";

export default function Producao({ params, query, fila }) {
  const id = params.id;
  const avisar = useAvisar();
  const { p, erro, recarregar } = useProjeto(id);
  const { B, recarregar: recBlocos } = useBlocos(id, p);
  const [sel, setSel] = useState(() => (query && query.get("b") ? Math.max(0, +query.get("b") - 1) : null));  // ?b=N: veio do Procurar
  const [efeitos, setEfeitos] = useState([]);
  const [minis, setMinis] = useState({});
  const [janela, setJanela] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [agora, setAgora] = useState(null);
  const videoRef = useRef(null);
  const teclaRef = useRef(null);

  useEffect(() => {
    let vivo = true;
    lerEfeitos(id).then(x => { if (vivo) setEfeitos(x); });
    lerMinis(id).then(x => { if (vivo) setMinis(x); });  // só o que a mídia já tem
    return () => { vivo = false; };
  }, [id]);
  const bs = comBlocos(B) ? B.blocos : null;
  useEffect(() => { if (bs && (sel == null || !bs[sel])) setSel(selInicial(bs)); }, [bs, sel]);
  useEffect(() => { setAgora(null); }, [sel]);
  useEffect(() => {
    const tecla = ev => { if (teclaRef.current) teclaRef.current(ev); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  if (!p) return <SemProjeto erro={erro} aoTentar={recarregar} />;

  const e = p.entrada || {}, cenas = p.cenas || [];
  const rod = p.estado === "rodando", montada = st(p, "montagem") === "ok", anim = !!e.animado;
  const refaz = anim && !!p.video;  // vídeo animado pronto: o botão refaz as cenas e grava de novo
  const parada = !rod && !montada && st(p, "render_cenas") === "ok";  // parou para revisão antes da montagem: o botão monta
  const sb = st(p, "direcao") === "ok" && !(p.aprovacoes || {}).storyboard;
  const T = total(p, B), legOn = (e.legenda || "palavra") !== "nenhuma";
  const k = bs && sel != null && bs[sel] ? sel : 0, b = bs ? bs[k] : null;
  const podeRetomar = !!p.voz || (!!bs && bs.some(x => x.estado !== "pendente"));
  const verK = bs ? blocoParaVer(bs) : -1;
  const cabInicial = bs ? bs.filter(aprovado).reduce((a, x) => Math.max(a, x._ini + x._dur), 0) : 0;
  const capa = cenas.find(c => c.arquivo && /\.(jpe?g|png|webp)$/i.test(c.arquivo));
  const pl = b && b.video && b.estado === "pronto" ? { src: arq(id, b.video), tag: `bloco ${k + 1} · prévia`, ofs: b._ini, soBloco: true }
    : p.video ? { src: arq(id, p.video_arquivo || "saida/video_final.mp4"), tag: anim ? "animado" : "montado" }
    : { capa: capa && arq(id, capa.arquivo), tag: "ainda sem vídeo", msg: bs ? "A prévia aparece quando o bloco ficar pronto." : anim ? "O vídeo aparece aqui quando a animação terminar." : "O vídeo aparece aqui quando a montagem terminar." };
  const ofs = pl.ofs || 0;

  const irPara = t => {
    t = Math.max(0, Math.min(T, t));
    setAgora(t);
    const v = videoRef.current;
    if (v && v.duration) v.currentTime = Math.max(0, Math.min(v.duration - 0.01, t - ofs));
  };
  // ← → de quadro em quadro (Shift: 1 s); a prévia vai junto
  teclaRef.current = ev => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    if ((ev.target.closest && ev.target.closest(FORA_TECLAS)) || document.querySelector(".janela-fundo")) return;
    const v = videoRef.current, atual = v ? ofs + v.currentTime : (agora ?? cabInicial);
    ev.preventDefault();
    if (v && !v.paused) v.pause();
    irPara(atual + (ev.key === "ArrowLeft" ? -1 : 1) * (ev.shiftKey ? 1 : 1 / 30));
  };

  const tudo = () => Promise.all([recarregar(), recBlocos(), fila && fila.recarregar ? fila.recarregar() : null]);
  const fazer = async (nome, fn) => {
    setOcupado(nome);
    try { await fn(); await tudo(); } catch (er) { avisar(er.message || String(er), "erro"); } finally { setOcupado(""); }
  };
  const acaoPausar = () => fazer("pausar", async () => { const r = await pausar(id); avisar(r.ok ? "Produção pausada." : "Nada rodando para pausar."); });
  const acaoRetomar = () => fazer("retomar", async () => {
    const montar = janela && janela.montar, refazer = janela && janela.refazer;
    await (refazer ? refazerAnimado(id) : montar ? montarVideo(id) : retomar(id)); setJanela(null);
    avisar(refazer ? "A animação vai ser refeita." : montar ? "Montagem começou." : "Produção retomada.");
  });
  const acaoStoryboard = () => fazer("storyboard", async () => { await aprovarStoryboard(id); avisar("Storyboard aprovado."); });
  const acaoAprovar = avancar => fazer("aprovar", async () => {
    const n = k + 1, r = await aprovarBloco(id, n);
    avisar(`Bloco ${n} aprovado${r.retomou ? "; a produção seguiu" : ""}.`);
    await recBlocos();  // relê antes: sem avançar, o bloco aberto vem dos blocos já atualizados, como na tela atual
    setSel(avancar && k + 1 < bs.length ? k + 1 : null);
  });
  const acaoPlanos = () => fazer("planos", async () => {
    const n = k + 1;
    avisar(`Pedindo para refazer os planos recusados do bloco ${n}…`);
    const r = await reprovarBloco(id, n, { planos: true });
    avisar(`Refazendo os planos recusados do bloco ${n}${r.retomou ? "; a produção seguiu" : ""}.`);
  });
  const acaoReprovar = desde => fazer("reprovar", async () => {
    const n = k + 1, r = await reprovarBloco(id, n, { desde });
    setJanela(null);
    avisar(`Bloco ${n} vai ser refeito${r.retomou ? "; a produção seguiu" : ""}.`);
  });
  const acaoLegenda = () => fazer("legenda", async () => {
    await configurar(id, { legenda: legOn ? "nenhuma" : "palavra" });
    avisar(`Legendas ${legOn ? "desligadas" : "ligadas (palavra a palavra)"}. Vale a partir da próxima montagem.`);
  });
  const acaoAuto = ligar => fazer("auto", async () => {
    await ligarAuto(id, ligar);
    avisar(ligar ? "Produção em 100% automático." : "Produção passo a passo: você aprova cada bloco.");
  });
  const acaoConferir = () => fazer("conferir", async () => { await revisar(id); avisar("Conferência começou; os apontamentos aparecem aqui quando terminar."); });
  const abrirTroca = n => {
    if (rod) { avisar("Espere a etapa atual terminar para trocar uma cena.", "erro"); return; }
    setJanela({ tipo: "trocar", n });
  };
  const fechar = () => setJanela(null);
  const retomarTitulo = montada ? "Montar o vídeo de novo?" : "Continuar a produção?";

  return (
    <Projeto p={p} id={id} etapa="producao" recarregar={recarregar}>
      <div className="pd-tela">
        <div className="fila pd-acoes">
          {rod ? (
            <DoisToques className="bt bt-fantasma" data-fn="pr_pausar" title="Para a produção; Continuar retoma de onde parou" sim="Sim, pausar"
              aviso="A etapa em andamento para; Continuar retoma de onde parou." disabled={ocupado === "pausar"} aoConfirmar={acaoPausar}>
              <Pause className="ico ico-p" />Pausar
            </DoisToques>
          ) : sb ? (
            <button type="button" className="bt bt-principal" data-fn="pr_storyboard" disabled={ocupado === "storyboard"} onClick={acaoStoryboard}>
              <Check className="ico ico-p" />Aprovar o storyboard</button>
          ) : null}
          {!rod && (
            <button type="button" className={sb ? "bt" : "bt bt-principal"} data-fn="pr_pausar" disabled={!podeRetomar || ocupado === "retomar"}
              title={podeRetomar ? "Na Produção, Retomar refaz só as cenas trocadas" : "Narre o roteiro primeiro (etapa Voz)"}
              onClick={() => setJanela(refaz ? { tipo: "retomar", refazer: true, titulo: "Fazer a animação de novo?",
                texto: "A IA escreve as cenas de novo e o vídeo é gravado outra vez na placa de vídeo. O vídeo de agora fica guardado na pasta saida/versoes." }
                : parada ? { tipo: "retomar", montar: true, titulo: "Montar o vídeo?" } : { tipo: "retomar" })}>
              <Play className="ico ico-p" />{refaz ? "Fazer a animação de novo" : montada ? "Montar de novo" : parada ? "Montar o vídeo" : "Continuar a produção"}</button>
          )}
          {verK >= 0 && verK !== k && <button type="button" className="bt" onClick={() => setSel(verK)}>Ver o bloco {verK + 1}</button>}
          {!anim && <button type="button" className="bt" data-fn="pr_trocar_cena" disabled={!cenas.length || rod}
            title={!cenas.length ? "Ainda não há cenas (direção visual)" : rod ? "Espere a etapa atual terminar" : "Mande uma imagem ou um vídeo seu para uma cena"}
            onClick={() => abrirTroca(null)}><Upload className="ico ico-p" />Trocar uma cena</button>}
          {!anim && <a className="bt bt-fantasma" href={hrefDe("/p/" + U(id) + "/previa")}><Eye className="ico ico-p" />Ver a prévia de 10 s</a>}
          <MenuMais ariaLabel="Mais ações da produção">
            <ItemMenu data-fn="pr_criar_video_completo" Icone={Play} titulo="Produzir tudo" nota="Criar vídeo completo: roda as etapas que faltam"
              disabled={rod || !podeRetomar} onClick={() => setJanela({ tipo: "retomar", titulo: "Produzir tudo?", texto: "Criar vídeo completo: roda as etapas que faltam, respeitando como seguir após a revisão." })} />
            {!anim && <ItemMenu data-fn="pr_corrigir_bloco" Icone={Layers} titulo="Corrigir um bloco" nota="Depois da montagem: corrige uma cena apontada pela revisão"
              disabled={!montada || rod} onClick={() => setJanela({ tipo: "corrigir", titulo: "Corrigir um bloco" })} />}
            {!anim && <ItemMenu data-fn="pr_linha_atalho" Icone={Film} titulo="Abrir a linha do tempo" nota="aparece depois da voz e da direção" href={hrefDe("/p/" + U(id) + "/linha")} />}
            {anim ? null : e.obra ? (
              <ItemMenu data-fn="pr_mapa" Icone={Mapa} titulo="Conferir mapa" nota="Opcional: ver as regiões do quadro, corrigir um nome, apagar ou desenhar uma caixa"
                href={"/web/mapa.html?p=" + U(id)} target="_blank" rel="noopener noreferrer" />
            ) : <ItemMenu data-fn="pr_mapa" Icone={Mapa} titulo="Conferir mapa" nota="Só em vídeos com mapa de regiões do quadro" disabled />}
            {!anim && <ItemMenu data-fn="pr_flow_prompts" Icone={Copy} titulo="Copiar prompts para o Flow" nota="Fica na Entrega, em Imagens do Flow" href={hrefDe("/p/" + U(id) + "/entrega")} />}
            {!anim && <ItemMenu data-fn="pr_estimar_creditos" Icone={Coins} titulo="Estimar créditos e tokens" nota="Em Cenas e materiais" href={hrefDe("/p/" + U(id) + "/cenas")} />}
            <hr />
            <ItemMenu Icone={Zap} titulo="Modo turbo de produção" nota={estaFora("turbo") ? "Vai chegar na versão Pro" : "Planeja, constrói e confere tudo de uma vez"} breve />
            <ItemMenu data-fn="auto_licoes_da_producao" Icone={Sparkles} titulo="Lições deste vídeo" nota="No fim, o que foi trocado vira regra" breve />
            <ItemMenu data-fn="auto_importar_ensinado" Icone={BookOpen} titulo="Regras do produto" nota="O que foi ensinado vira guia das etapas" breve />
            <ItemMenu Icone={ScrollText} titulo="Ver log" nota="Na Fila e pendências: ler e copiar o registro" href={hrefDe("/fila")} />
          </MenuMais>
        </div>

        {/* o capricho da produção (Rápido / Padrão / Claude MOTOR MORPH), como a tela anterior mostra aqui */}
        {!anim && <RoteiroCapricho id={id} desligado={rod} />}

        <div className="pd-grade">
          <PdEtapas id={id} p={p} B={B} legOn={legOn} ocupado={ocupado} aoLegenda={acaoLegenda} />
          <PdBloco id={id} p={p} B={B} k={k} aoSel={setSel} ocupado={ocupado} aoAprovar={acaoAprovar} aoPlanos={acaoPlanos}
            aoRefazer={() => setJanela({ tipo: "refazer" })} aoCorrigir={() => setJanela({ tipo: "corrigir", titulo: "Refazer um trecho" })}
            player={<PdPlayer {...pl} T={T} videoRef={videoRef} aoTempo={setAgora} />} />
          <PdLado id={id} p={p} ocupado={ocupado} aoConferir={acaoConferir} aoAuto={acaoAuto} />
        </div>

        {!anim && <PdLinha id={id} p={p} B={B} T={T} k={k} minis={minis} efeitos={efeitos} cabeca={agora ?? cabInicial}
          aoBloco={setSel} aoCena={abrirTroca} aoIr={irPara} />}
      </div>

      <AnimatePresence>
        {janela && janela.tipo === "retomar" && <JanelaRetomar key="retomar" p={p} titulo={janela.titulo || retomarTitulo} texto={janela.texto}
          ocupado={ocupado === "retomar"} aoFechar={fechar} aoConfirmar={acaoRetomar} />}
        {janela && janela.tipo === "refazer" && <JanelaRefazer key="refazer" titulo={`Refazer o bloco ${k + 1}`} botao={`Refazer o bloco ${k + 1}`}
          texto={"Só este bloco é refeito, a partir da etapa escolhida. Usa a placa de vídeo e a IA." + navegador(p)}
          ocupado={ocupado === "reprovar"} aoFechar={fechar} aoConfirmar={acaoReprovar} />}
        {janela && janela.tipo === "corrigir" && <JanelaCorrigir key="corrigir" id={id} p={p} titulo={janela.titulo} aoFechar={fechar} aoFeito={tudo} />}
        {janela && janela.tipo === "trocar" && <JanelaTrocar key="trocar" id={id} p={p} n0={janela.n} aoFechar={fechar} aoFeito={tudo} />}
      </AnimatePresence>
    </Projeto>
  );
}

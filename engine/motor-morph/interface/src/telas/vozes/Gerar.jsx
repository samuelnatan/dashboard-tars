// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import Cabeca from "./Cabeca.jsx";
import Progresso from "./Progresso.jsx";
import Sessao from "./Sessao.jsx";
import Texto from "./Texto.jsx";
import Ultimo from "./Ultimo.jsx";
import VozApi from "./VozApi.jsx";
import VozCartao from "./VozCartao.jsx";
import { MEM, grava, gravaTexto, ler, lerTexto, pedido, primeiraFrase, quemFala, useTocador, useVoz, vozDoServidor } from "./comum.js";
import { FIM, cancelar, gerar, lerFavoritas, lerRitmo, lerVozes, situacao } from "./dados.js";

export default function Gerar({ query, fila }) {
  const avisar = useAvisar();
  // voz local (OmniVoice na placa) ou voz por API (o texto vai ao Google); no modo PC fraco, sem escolha, começa na API
  const [modoEscolhido, setModo] = useState(() => ler("motor_morph_voz_modo", null));
  const modo = modoEscolhido || ((((fila && fila.dados) || {}).gpu || {}).pc_fraco ? "api" : "local");
  const { v, mudar, mudarAjuste } = useVoz();
  const aoErroSom = useCallback(e => avisar(e.message, "erro"), [avisar]);
  const tocador = useTocador(aoErroSom);
  const [texto, setTexto] = useState(lerTexto);
  const [cpm, setCpm] = useState(null);
  const [vozes, setVozes] = useState(null);
  const [favs, setFavs] = useState([]);
  const [erroVozes, setErroVozes] = useState("");
  const [job, setJob] = useState(MEM.job);
  const [sit, setSit] = useState(MEM.sit);
  const [sessao, setSessao] = useState(MEM.sessao);
  const [pausado, setPausado] = useState(MEM.pausado);
  const [ultimo, setUltimo] = useState(MEM.ultimo);
  const [ocupado, setOcupado] = useState("");
  const [erroCampo, setErroCampo] = useState(null); const refTexto = useRef(null); const refVoz = useRef(null);
  useEffect(() => { Object.assign(MEM, { job, sit, sessao, pausado, ultimo }); }, [job, sit, sessao, pausado, ultimo]);

  // a estimativa de tempo usa a velocidade medida da voz escolhida; sem ela, a conta padrão
  const vozId = v.voz && v.voz.id;
  useEffect(() => { lerRitmo(vozId).then(r => setCpm(r.cpm)).catch(() => setCpm(null)); }, [vozId]);

  const carregarVozes = useCallback(async () => {
    setErroVozes("");
    const [vz, fv] = await Promise.allSettled([lerVozes(), lerFavoritas()]);
    if (vz.status === "fulfilled") setVozes(vz.value);
    else { setVozes([]); setErroVozes(vz.reason ? vz.reason.message : "erro"); }
    setFavs(fv.status === "fulfilled" ? fv.value : []);
    return { lista: vz.status === "fulfilled" ? vz.value : [], ids: fv.status === "fulfilled" ? fv.value : [] };
  }, []);
  const qv = query ? query.get("v") : null;
  useEffect(() => {
    carregarVozes().then(({ lista, ids }) => {
      const x = qv && lista.find(z => z.id === qv);
      if (x) mudar("voz", vozDoServidor(x));
      else if (!ler("motor_morph_voz", null) && lista.length) mudar("voz", vozDoServidor(lista.find(z => ids.includes(z.id)) || lista[0]));
    });
  }, [carregarVozes, qv, mudar]);

  const acompanhar = useCallback((id, t, voz, contar) => {
    MEM.info[id] = { texto: t, voz: voz || "", contar: !!contar };
    setSit({ situacao: "na_fila" });
    setJob(id);
  }, []);

  useEffect(() => {
    if (!job) return undefined;
    let vivo = true;
    let t = null;
    const passo = async () => {
      const s = await situacao(job).catch(e => ({ situacao: "falhou", erro: e.message }));
      if (!vivo) return;
      setSit(s);
      if (FIM.includes(s.situacao)) {
        clearInterval(t);
        const info = MEM.info[job] || {};
        if (s.situacao === "pronto") setSessao(l => (l.some(x => x.job === job) ? l : [{ job, texto: info.texto || "", voz: info.voz || "", dur: s.duracao_s || 0 }, ...l]));
      }
    };
    passo();
    t = setInterval(passo, 1000);
    return () => { vivo = false; clearInterval(t); };
  }, [job]);

  // vindo do Histórico com "Refazer os marcados": acompanha aqui o trabalho que já começou lá
  const qjob = query ? query.get("job") : null;
  const qt = query ? query.get("t") : null;
  useEffect(() => {
    if (!qjob || MEM.vistos.has(qjob)) return;
    MEM.vistos.add(qjob);
    setPausado(null);
    acompanhar(qjob, qt || "refazendo", "", false);
  }, [qjob, qt, acompanhar]);

  const fazer = async (nome, fn) => {
    setOcupado(nome);
    try { await fn(); } catch (e) { avisar(e.message, "erro"); } finally { setOcupado(""); }
  };
  const conferir = () => {
    const e = !texto.trim() ? { campo: "texto", msg: "Escreva o texto que a voz vai falar." }
      : v.modo === "clone" && !v.voz ? { campo: "voz", msg: "Escolha uma voz na Biblioteca primeiro." } : null;
    setErroCampo(e);
    if (!e) return true;
    avisar(e.msg, "erro");
    const alvo = (e.campo === "texto" ? refTexto : refVoz).current;
    if (alvo) alvo.focus({ preventScroll: true });
    return false;
  };
  const aoGerar = () => fazer("gerar", async () => {
    if (!conferir()) return;
    const t = texto.trim();
    const pd = pedido(v, t);
    const r = await gerar(pd);
    setUltimo({ pd, texto: t, voz: quemFala(v) });
    setPausado(null);
    acompanhar(r.id, t, quemFala(v), true);
  });
  const aoFrase = () => fazer("frase", async () => {
    if (!conferir()) return;
    const f = primeiraFrase(texto);
    const r = await gerar(pedido(v, f));
    acompanhar(r.id, f, quemFala(v), true);
  });
  const aoParar = () => fazer("parar", async () => { setPausado(null); await cancelar(job); });
  // pausar = parar guardando o pedido; o mesmo pedido de novo cai no mesmo manifesto e só gera os blocos que faltam
  const aoPausar = () => fazer("pausar", async () => { setPausado(ultimo || null); await cancelar(job); });
  const aoContinuar = () => fazer("continuar", async () => {
    const p = pausado;
    const r = await gerar(p.pd);
    setPausado(null);
    acompanhar(r.id, p.texto, p.voz, true);
  });
  const aoEscolher = x => {
    const nova = vozDoServidor(x);
    mudar("voz", nova);
    mudar("modo", "clone");
    setErroCampo(e => (e && e.campo === "voz" ? null : e));
    avisar(`Voz escolhida: ${nova.nome}`);
  };

  const s = sit || {};
  const gerando = !!job && !FIM.includes(s.situacao);
  const pronto = s.situacao === "pronto" ? job : null;
  return (
    <div className="vozes">
      <Cabeca aba="gerar" subtitulo="Cole o texto, escolha a voz e gere a narração." />
      <div className="segmentos vozes-modo" role="group" aria-label="Voz local ou voz por API" data-fn="vozes_modo_api">
        {[["local", "Voz local"], ["api", "Voz por API"]].map(([k, n]) => (
          <button key={k} type="button" className={k === modo ? "ativo" : ""} aria-pressed={k === modo} onClick={() => { setModo(k); grava("motor_morph_voz_modo", k); }}>{n}</button>
        ))}
      </div>
      <div className="gerar-grade">
        <Texto v={v} mudar={mudar} texto={texto} aoTexto={t => { setTexto(t); gravaTexto(t); setErroCampo(e => (e && e.campo === "texto" ? null : e)); }} cpm={cpm}
          campoRef={refTexto} erro={erroCampo && erroCampo.campo === "texto" ? erroCampo.msg : ""}
          nota={modo === "api" ? "Vai pela internet em partes de alguns milhares de caracteres; cada parte é um pedido na cota do serviço." : ""} />
        {modo === "api" ? <VozApi texto={texto} idioma={v.idioma} avisar={avisar} /> : (
          <VozCartao v={v} mudar={mudar} mudarAjuste={mudarAjuste} vozes={vozes} favs={favs} erroVozes={erroVozes} aoTentarVozes={carregarVozes}
            aoEscolher={aoEscolher} tocador={tocador} gerando={gerando} ocupado={ocupado} aoGerar={aoGerar} aoFrase={aoFrase}
            vozRef={refVoz} erroVoz={!!erroCampo && erroCampo.campo === "voz"} />
        )}
      </div>
      {modo === "local" && <AnimatePresence initial={false}>
        {job && !pronto && (
          <Progresso key="progresso" sit={sit} pausado={pausado} gerando={gerando} ocupado={ocupado} aoParar={aoParar} aoPausar={aoPausar} aoContinuar={aoContinuar} />
        )}
      </AnimatePresence>}
      {modo === "local" && <div className="baixo-grade">
        <Ultimo key={pronto || "nada"} job={pronto} sit={sit} info={pronto ? MEM.info[pronto] : null} v={v} tocador={tocador}
          aoRefazer={(id, t) => { setPausado(null); acompanhar(id, t, "", false); }} />
        <Sessao sessao={sessao} tocador={tocador} />
      </div>}
    </div>
  );
}

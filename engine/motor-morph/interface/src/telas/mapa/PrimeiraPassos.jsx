// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Brain, Check, Cpu, Film, Folder, FolderOpen, HardDrive, Info, LogIn, MemoryStick, Mic, Monitor, RefreshCw, TriangleAlert, Users } from "lucide-react";
import { api } from "../../api.js";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { escolherPasta, gbDaPlaca, num, usePerfil } from "../ajustes/dados.js";
import { entrar, lojaLogin, useLoja } from "../cerebro/dados.js";
import { useEntrada } from "./dados.js";
import FaixaPreparo from "../preparo/FaixaPreparo.jsx";

// undefined: ainda lendo; null: falta (vira pendência na tela); texto: o que foi achado
const situacao = v => (v === undefined ? <span className="texto-p mp-pendente">conferindo…</span>
  : v === null ? <span className="selo selo-atraso">falta</span> : <span className="selo selo-ok">{v}</span>);

const Resultado = ({ r }) => (
  <div className={r.ok ? "pa-resumo" : "pa-aviso"} role="status">
    {r.ok ? <Check className="ico ico-p" /> : <TriangleAlert className="ico" />}<span>{String(r.msg).replace(/^[✓✗]\s*/, "")}</span>
  </div>
);

function Cab({ n, titulo, texto, children }) {
  return (
    <div className="cartao-cab">
      <div>
        <span className="rotulo">Passo {n}</span>
        <h2 className="titulo-secao">{titulo}</h2>
        <p className="texto-p">{texto}</p>
      </div>
      {children}
    </div>
  );
}

// as mesmas leituras de Ajustes > Sistema (perfil da máquina) e do rodapé (motor de voz)
function Maquina() {
  const entrada = useEntrada();
  const perfil = usePerfil();
  const [voz, setVoz] = useState();
  const lerVoz = () => api("/api/vozlab/omnivoice/status").then(setVoz, e => setVoz({ erro: e.message }));
  useEffect(() => { lerVoz(); }, []);
  const m = perfil.dados && perfil.dados.medida, lendo = perfil.erro ? null : undefined;
  const vozOk = voz && (voz.status === "online" ? "pronto para narrar" : voz.launcher_available ? "instalado" : null);
  const linhas = [
    [MemoryStick, "Memória", "Quanta memória o computador tem", m ? `${num(m.ram_gb)} GB` : lendo],
    [Monitor, "Placa de vídeo", "Qual placa e quanta memória ela tem", m ? (m.placa_fabricante ? `${m.placa_nome || "placa encontrada"} · ${gbDaPlaca(m)}` : null) : lendo],
    [Cpu, "Processador", "Quantos núcleos ele tem", m ? `${m.fisicos || "?"} núcleos` : lendo],
    [Mic, "Motor de voz do MOTOR MORPH", "Se está instalado e pronto para narrar", vozOk],
  ];
  const faltas = [perfil.erro && `Não deu para medir a máquina: ${perfil.erro}`, ...((perfil.dados && perfil.dados.recomendado.avisos) || []),
    voz && !vozOk && (voz.erro ? `O motor de voz não respondeu: ${voz.erro}`
      : "O motor de voz não foi encontrado nesta pasta. Rode o INSTALAR_MOTOR_MORPH.bat de novo: ele continua de onde parou. Se a sua placa não roda o motor, dá para narrar com uma voz por API (Fish Audio, ElevenLabs ou Google), em Conexões.")].filter(Boolean);
  return (
    <>
      <Cab n={1} titulo="Sua máquina" texto="O MOTOR MORPH confere o que ele precisa para criar vídeos.">
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => { perfil.recarregar(); lerVoz(); }} data-fn="primeira_abertura_nova">
          <RefreshCw className="ico ico-p" />Verificar de novo
        </button>
      </Cab>
      <div className="linhas pa-linhas">
        {linhas.map(([Icone, titulo, meta, valor], i) => (
          <motion.div key={titulo} className="linha" {...entrada(i)}>
            <span className="pa-item-ico"><Icone className="ico" /></span>
            <div className="linha-texto"><p className="linha-titulo">{titulo}</p><p className="linha-meta">{meta}</p></div>
            {situacao(valor)}
          </motion.div>
        ))}
      </div>
      {faltas.map(t => <div key={t} className="pa-aviso" role="alert"><TriangleAlert className="ico" /><span>{t}</span></div>)}
      {m && voz && !faltas.length && <Resultado r={{ ok: true, msg: "Tudo certo: esta máquina dá conta." }} />}
    </>
  );
}

function Cerebro({ config }) {
  const avisar = useAvisar();
  const logins = useLoja(lojaLogin);
  const [r, setR] = useState(null);
  const ig = config && config.dados && config.dados.inteligencia;
  const testar = async () => {
    setR({ testando: true });
    // sem modelo: o servidor testa a IA que hoje escreve os roteiros, com o login que já está no PC
    try { setR(await api("/api/inteligencia/confirmar", { funcao: "escrita" })); }
    catch (e) { setR({ ok: false, msg: e.message }); }
  };
  const login = r && r.abrir && logins[r.abrir];
  return (
    <>
      <Cab n={2} titulo="IA de texto" texto="Quem pesquisa e escreve os roteiros. Usa a sua própria conta de IA.">
        <a href={hrefDe("/inteligencia")} className="bt bt-fantasma bt-pequeno">Trocar a IA de texto<ArrowRight className="ico ico-p" /></a>
      </Cab>
      <div className="linhas pa-linhas">
        <div className="linha">
          <span className="pa-item-ico"><Brain className="ico" /></span>
          <div className="linha-texto"><p className="linha-titulo">IA de texto de hoje</p><p className="linha-meta">{ig ? ig.selo.texto : "conferindo…"}</p></div>
          <button type="button" className="bt bt-pequeno" onClick={testar} disabled={!!(r && r.testando)} data-fn="primeira_abertura_nova">
            {r && r.testando ? "Testando…" : r ? "Testar de novo" : "Testar a IA de texto"}
          </button>
        </div>
      </div>
      <div data-fn="preparo_assistente_automatico"><FaixaPreparo /></div>
      {r && !r.testando && <Resultado r={r} />}
      {r && r.abrir && (
        <div className="fila">
          <button type="button" className="bt bt-pequeno" onClick={() => entrar(r.abrir, avisar)}><LogIn className="ico ico-p" />Entrar na conta</button>
          {login && login.msg && <span className="texto-p" role="status">{login.msg}</span>}
        </div>
      )}
    </>
  );
}

function Comunidade() {
  return (
    <>
      <Cab n={3} titulo="Entrar pela comunidade" texto="Libera tudo o que vem na versão Pro.">
        {estaFora("conta") && <span className="selo">só na versão Pro</span>}
      </Cab>
      <div className="pa-comunidade">
        <span className="pa-item-ico grande"><Users className="ico" /></span>
        <div>
          <p className="linha-titulo">Já é da comunidade?</p>
          <p className="texto-2">Entre com a sua conta da comunidade. Leva menos de um minuto.</p>
          <div className="fila">
            <button type="button" className="bt" disabled aria-disabled="true" data-fn="primeira_abertura_nova">
              Entrar pela comunidade<ArrowRight className="ico ico-p" /><span className="selo selo-breve">em breve</span>
            </button>
            <span className="texto-p">Abre no seu navegador.</span>
          </div>
        </div>
      </div>
      {estaFora("conta") && <p className="texto-p">Na versão Pro:</p>}
      <ul className="pa-vantagens">
        <li><Check className="ico" />Todos os estilos de vídeo</li>
        <li><Check className="ico" />Atualizações antes de todo mundo</li>
        <li><Check className="ico" />Ajuda direto da comunidade</li>
      </ul>
      <p className="pa-nota"><Info className="ico ico-p" />{estaFora("conta") ? "Na versão gratuita este passo não vale: é só continuar." : "Pode pular por enquanto: é só continuar."}</p>
    </>
  );
}

// a pasta vem de GET /api/beta; gravar liga projetos/ à pasta escolhida, sem copiar nada (rotas_beta.apontar_projetos)
function Pasta() {
  const perfil = usePerfil();
  const m = perfil.dados && perfil.dados.medida;
  const [pasta, setPasta] = useState("");
  const [r, setR] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { api("/api/beta").then(e => setPasta(e.pasta_projetos || ""), e => setR({ ok: false, msg: e.message })); }, []);
  const fazer = async f => {
    setOcupado(true); setR(null);
    try { await f(); } catch (e) { setR({ ok: false, msg: e.message }); } finally { setOcupado(false); }
  };
  const escolher = () => fazer(async () => { const x = await escolherPasta(); if (x && x.pasta) { setPasta(x.pasta); setR({ ok: true, msg: "Pasta escolhida. Clique em Usar esta pasta para gravar." }); } });
  const usar = () => fazer(async () => { const x = await api("/api/beta/pasta", { pasta: pasta.trim() }); setR({ ok: true, msg: `Os projetos vão para ${x.pasta}` }); });
  return (
    <>
      <Cab n={4} titulo="Pasta dos projetos" texto="Roteiros, narrações e vídeos prontos ficam todos aqui." />
      <label className="rotulo" htmlFor="pa-pasta">Onde guardar</label>
      <div className="pa-campo-pasta">
        <span>
          <Folder className="ico" />
          <input className="campo" id="pa-pasta" type="text" value={pasta} onChange={e => setPasta(e.target.value)} placeholder="Caminho completo, ex.: D:\Vídeos MOTOR MORPH" />
        </span>
        <button type="button" className="bt" onClick={escolher} disabled={ocupado} data-fn="primeira_abertura_nova">
          <FolderOpen className="ico ico-p" />Escolher outra
        </button>
        <button type="button" className="bt" onClick={usar} disabled={ocupado || !pasta.trim()} data-fn="primeira_abertura_nova">Usar esta pasta</button>
      </div>
      {r && <Resultado r={r} />}
      <div className="pa-pasta-info">
        <div className="linha">
          <span className="pa-item-ico"><HardDrive className="ico" /></span>
          <div className="linha-texto"><p className="linha-titulo">Espaço livre</p><p className="linha-meta">No disco do MOTOR MORPH</p></div>
          {situacao(m ? `${num(m.disco_livre_gb)} GB` : perfil.erro ? null : undefined)}
        </div>
        <div className="linha">
          <span className="pa-item-ico"><Film className="ico" /></span>
          <div className="linha-texto"><p className="linha-titulo">Espaço por vídeo</p><p className="linha-meta">Vídeo longo · estimativa</p></div>
          <span className="texto-p">de 1 a 5 GB</span>
        </div>
      </div>
      <label className="pa-marcar">
        <input type="checkbox" disabled aria-disabled="true" data-fn="primeira_abertura_nova" />
        Guardar cópia dos roteiros numa subpasta<span className="selo selo-breve">em breve</span>
      </label>
    </>
  );
}

export default function PassoConteudo({ n, config }) {
  if (n === 1) return <Maquina />;
  if (n === 2) return <Cerebro config={config} />;
  if (n === 3) return <Comunidade />;
  return <Pasta />;
}

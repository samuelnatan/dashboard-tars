// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ArrowLeftRight, CircleHelp, Cpu, ExternalLink, Globe, Image as Imagem, Info, KeyRound, Lock, Plug, RefreshCw, TriangleAlert, X } from "lucide-react";
import "../estilo/conexoes.css";
import { OPS, S } from "./conexoes/servicos.js";
import { useConexoes, useNavegador, validaveis } from "./conexoes/dados.js";
import Servico from "./conexoes/Servico.jsx";
import FlowPassos from "./conexoes/FlowPassos.jsx";
import { ha } from "./conexoes/flowPassos.js";
import JanelaChave from "./conexoes/JanelaChave.jsx";
import OutrasIAs from "./conexoes/OutrasIAs.jsx";
import AvisoGemini from "./conexoes/AvisoGemini.jsx";
import AvisoGoogle from "./conexoes/AvisoGoogle.jsx";
import { estaFora } from "../dados.js";
import { hrefDe } from "../rota.js";

const ABAS = [["Geral", hrefDe("/ajustes")], ["Conexões", ""], ["IA de texto", hrefDe("/inteligencia")], ["Placa de vídeo", hrefDe("/ajustes?secao=sistema")], ["Pastas e arquivos", hrefDe("/ajustes")], ["Conta e Turbo", "/conta"]];
const ATALHOS = [["s-fontes", "Fontes", Imagem], ["s-navegador", "Navegador", Globe], ["s-chaves", "Serviços por chave", KeyRound], ["s-quem", "Quem atende", ArrowLeftRight], ["s-motores", "Motores no PC", Cpu], ["s-ias", "Outras IAs", Plug]];
const CHAVE_FAIXA = "motor_morph.faixa.conexoes";
const COR_SITE = { testado: "selo-ok", "não testado": "selo-atraso", "em conferência": "selo-atraso" };
const lerFaixa = () => { try { return localStorage.getItem(CHAVE_FAIXA) !== "fechada"; } catch { return true; } };
// os mesmos nomes da tela atual (conexoes.js e inteligencia.js)
const AREA = { escrita: "Roteiro", direcao: "Direção e prompts", motion: "Motion por código", busca: "Busca de mídia", visao: "Avaliar materiais", mimico: "Mímico", diretor: "Diretor" };
const NOME_IA = { claude: "Claude", fable: "Claude Fable", sonnet: "Claude Sonnet", opus: "Claude Opus", haiku: "Claude Haiku", codex: "Codex", antigravity: "Antigravity",
  opencode: "OpenCode", agente: "IA guia (MCP)", openai: "OpenAI", openrouter: "OpenRouter", local: "Modelo local" };

function Cab({ id, titulo, texto }) {
  return <div className="secao-cab"><div><h2 className="titulo-secao" id={id}>{titulo}</h2><p className="texto-p">{texto}</p></div></div>;
}

function Seletor({ campo, valor, rotulo, aoMudar, ...resto }) {
  return (
    <select className="campo" value={valor} aria-label={rotulo} onChange={e => aoMudar(campo, e.target.value)} {...resto}>
      {OPS[campo].filter(([, , k]) => !estaFora(k)).map(([o, n]) => <option key={o} value={o}>{n}</option>)}
    </select>
  );
}

// estado real da extensão (GET /api/navegador); o passo a passo continua na tela atual
function Extensao({ nav }) {
  const lido = nav && nav !== "erro", x = (lido && nav.extensao) || {};
  const viva = x.vista && Date.now() / 1000 - x.vista < 60, velha = x.vista && x.versao !== x.versao_pasta, bem = viva && !velha;
  const texto = !nav ? "carregando…" : !lido ? "ainda não disponível" : !x.vista ? "nunca vista desde que o MOTOR MORPH abriu" : `vista há ${ha(x.vista)}${x.site ? `, na aba ${x.site}` : ""}`;
  return (
    <div className="pilha" data-fn="cx_extensao_viva">
      <div className="hub-cab">
        <span className="tile" aria-hidden="true"><Globe className="ico" /></span>
        <div><strong className="reticencias cx-bloco-txt">Extensão do MOTOR MORPH</strong><span className="texto-p reticencias cx-bloco-txt">{bem && <span className="ponto" />}{texto}</span></div>
        {lido && <span className={bem ? "selo selo-ok" : "selo selo-atraso"}>{bem ? "Falando com o MOTOR MORPH" : "Parada"}</span>}
      </div>
      {velha && <p className="texto-p cx-atencao">A extensão do navegador é a versão {x.versao || "antiga"}, mas a desta instalação é a {x.versao_pasta}: carregue de novo a pasta da extensão.</p>}
      {x.sem_codigo && !viva && <p className="texto-p cx-atencao">Há {ha(x.sem_codigo)} uma extensão tentou ler a fila sem o código desta instalação (versão velha ou código não colado): o MOTOR MORPH recusou.</p>}
      {/* o passo a passo mora na tela atual: o link aparece sempre que a extensão não está comprovadamente bem */}
      {!bem && <p className="texto-p cx-atencao">{lido ? "A extensão não está falando com o MOTOR MORPH. " : ""}<a href={hrefDe("/navegador")}>Ver o passo a passo</a></p>}
      {lido && (nav.sites || []).length > 0 && (
        <ul className="cx-sites">{nav.sites.map(s => <li key={s.nome}><span>{s.nome}</span><span className={`selo ${COR_SITE[s.estado] || "selo-breve"}`}>{s.estado}</span></li>)}</ul>
      )}
    </div>
  );
}

export default function Conexoes({ config: casco }) {
  const { config, erro, carregar, testes, testar, validarTudo, entrar, esquecer, ajustar } = useConexoes(casco);
  const nav = useNavegador(15000);
  const [janela, setJanela] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [validando, setValidando] = useState(false);
  const [sobre, setSobre] = useState(1);
  const [faixa, setFaixa] = useState(lerFaixa);
  const [fora, setFora] = useState([]);  // funções que não estão nesta versão (a mesma lista que a tela atual usa)
  useEffect(() => { api("/api/beta/cortes").then(r => setFora(r.fora || [])).catch(() => {}); }, []);

  if (!config) return (
    <div className="conteudo">
      {erro ? (
        <div className="vazio" role="alert">
          <span className="vazio-ico"><TriangleAlert className="ico" /></span>
          <h3>Não deu para ler as conexões</h3><p>{erro}</p>
          <button type="button" className="bt bt-principal" onClick={carregar}>Tentar de novo</button>
        </div>
      ) : <p className="texto-p">carregando…</p>}
    </div>
  );

  const avisar = (ok, texto) => setAviso({ ok, texto, n: Date.now() });
  const acoes = {
    testar: s => testar(s),
    entrar: async s => { const r = await entrar(s); avisar(!!r.ok, r.msg || (r.ok ? "Janela aberta." : "Não deu para abrir a janela.")); },
    chave: s => setJanela({ tipo: "chave", s }),
  };
  const v = validaveis(config), feitos = v.filter(t => testes[t] && testes[t] !== "testando"), okN = feitos.filter(t => testes[t].ok).length;
  const semBanco = ["pexels", "pixabay"].map(id => S[id]).filter(s => !config[s.chave]);
  const linha = (id, i) => <Servico key={id} s={S[id]} i={i} config={config} testes={testes} acoes={acoes} />;
  const mostrarFaixa = ver => { setFaixa(ver); try { localStorage.setItem(CHAVE_FAIXA, ver ? "aberta" : "fechada"); } catch { /* sem localStorage vale só agora */ } };
  const irPara = id => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const mudar = async (campo, val) => {
    const d = campo === "youtube" ? { youtube: val !== "off", ...(val !== "off" ? { youtube_modo: val } : {}) } : campo === "juiz_visual" ? { juiz_visual: val === "true" } : { [campo]: val };
    try { await ajustar(d); avisar(true, "Salvo."); } catch (e) { avisar(false, "Não deu para salvar: " + e.message); carregar(); }
  };
  const validar = async () => {
    setValidando(true); setAviso(null);
    try { const r = await validarTudo(); if (r) avisar(r.ok === r.total, `${r.ok} de ${r.total} ok.`); }
    finally { setValidando(false); }
  };
  const pronto = (s, texto) => { setJanela(null); esquecer(s); carregar(); avisar(true, texto); };

  return (
    <div className="conteudo">
      <header className="topo-tela">
        <div>
          <span className="rotulo">Ajustes</span>
          <h1 className="titulo-cursivo">Conexões</h1>
          <p className="subtitulo">Conexões e APIs: quem participa da produção, quanto custa e se está funcionando agora.</p>
        </div>
        <div className="fila">
          <span className="texto-p">{feitos.length ? `${okN} de ${v.length} ok` : `${v.length} para testar`}</span>
          {!faixa && <button type="button" className="bt bt-fantasma bt-icone" onClick={() => mostrarFaixa(true)} aria-label="O que esta tela faz" title="O que esta tela faz"><CircleHelp className="ico" /></button>}
          <button type="button" className="bt bt-principal" onClick={validar} disabled={validando} data-fn="cx_validar"
            title="Testa cada serviço de verdade, sem gastar crédito pago. As ligações pendentes ficam de fora.">
            <RefreshCw className="ico" />{validando ? "Validando…" : "Validar tudo agora"}
          </button>
        </div>
      </header>

      <LayoutGroup id="abas-ajustes">
        <nav className="abas ajustes aba-desliza" aria-label="Seções dos ajustes" onMouseLeave={() => setSobre(1)}>
          {ABAS.filter(([, href]) => href !== "/conta" || !estaFora("conta")).map(([nome, href], i) => (
            <a key={nome} href={href || "#/conexoes"} className={href ? "aba" : "aba ativo"} aria-current={href ? undefined : "page"}
              title={href ? `${nome}` : undefined} onMouseEnter={() => setSobre(i)} onFocus={() => setSobre(i)} onBlur={() => setSobre(1)}>
              {nome}
              {sobre === i && <motion.span className="aba-risco" layoutId="risco-ajustes" transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }} />}
            </a>
          ))}
        </nav>
      </LayoutGroup>

      {aviso && <p key={aviso.n} className={aviso.ok ? "cx-aviso" : "cx-aviso erro"} role={aviso.ok ? "status" : "alert"}>{aviso.texto}
        <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => setAviso(null)} aria-label="Fechar o aviso"><X className="ico ico-p" /></button></p>}

      {faixa && (
        <div className="faixa">
          <Info className="ico" />
          <p><strong>O que esta tela faz:</strong> liga o MOTOR MORPH aos bancos de imagem, ao navegador, aos serviços por chave e aos motores do seu PC. Tudo fica guardado só aqui.</p>
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => mostrarFaixa(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação"><X className="ico ico-p" /></button>
        </div>
      )}

      <nav className="chips atalhos" aria-label="Nesta tela" data-fn="cx_lista">
        {ATALHOS.map(([id, nome, Ico]) => <button key={id} type="button" className="chip" onClick={() => irPara(id)}><Ico className="ico" />{nome}</button>)}
      </nav>

      <section className="secao" id="s-fontes" aria-labelledby="t-fontes">
        <Cab id="t-fontes" titulo="Fontes de imagem e vídeo" texto="O MOTOR MORPH busca cenas reais nestes lugares. As chaves dos bancos são grátis e ficam só neste PC." />
        <div className="aviso-chaves" data-fn="cx_destaque_chaves_bancos">
          <TriangleAlert className="ico" />
          {semBanco.length ? (
            <>
              <p><strong>Sem as chaves grátis do Pexels e do Pixabay</strong>, a busca de vídeo real fica fraca e o vídeo sai com muita imagem de IA.</p>
              {semBanco.map(s => <a key={s.id} className="bt bt-pequeno" href={s.url} target="_blank" rel="noopener noreferrer">Pegar a chave do {s.nome} ↗</a>)}
            </>
          ) : <p>As chaves grátis do Pexels e do Pixabay estão guardadas.</p>}
        </div>
        <div className="cartao chaves cx-linhas">
          <div className="chaves-cab" aria-hidden="true"><span className="rotulo">Serviço</span><span className="rotulo">Último teste</span><span className="rotulo">Estado</span><span /></div>
          <div className="cx-fn" data-fn="cx_bancos_midia">{["wikimedia", "pexels", "pixabay"].map(linha)}</div>
          <div className="cx-fn" data-fn="cx_youtube">{linha("youtube", 3)}</div>
          <div className="cx-fn" data-fn="cx_bancos_unsplash_europeana">{linha("unsplash", 4)}{linha("europeana", 5)}</div>
          <div className="cx-fn" data-fn="cx_chaves_bancos_extras">{linha("openverse", 6)}{linha("mapillary", 7)}</div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="cx_painel_fontes"><span>Ligar ou desligar cada fonte e ver quanto sobra do limite do dia</span><span className="selo selo-breve">em breve</span></div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="cx_banco_flickr"><span>Flickr: fotos em volta do lugar, só licença comercial</span><span className="selo selo-breve">em breve</span></div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="cx_fonte_videos_curtos"><span>Vídeos curtos (TikTok, Instagram) e sites de notícia</span><span className="selo selo-breve">em breve</span></div>
        </div>
      </section>

      <section className="secao" id="s-navegador" aria-labelledby="t-navegador">
        <Cab id="t-navegador" titulo="Geração no navegador" texto="A extensão própria do MOTOR MORPH gera as imagens e vídeos das cenas nos sites, na sua conta. Com &quot;Imagens geradas = externo&quot;, ela atende a produção em andamento sozinha." />
        <div className="cartao pilha">
          <Extensao nav={nav} />
          <p className="texto-p cx-atencao">Gerar em massa por automação pode ir contra as regras do site e travar a sua conta. O “Atender o MOTOR MORPH” vem desligado; a espera entre prompts é você quem escolhe na extensão (de fábrica, sorteio entre 30 e 45 s).</p>
          <FlowPassos nav={nav} testes={testes} acoes={acoes} avisar={(t, tipo) => avisar(tipo !== "erro", t)} />
          <div className="fila">
            <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/navegador")} title="Intervalo entre prompts" data-fn="cx_intervalo_flow">Intervalo entre prompts</a>
            <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/navegador")} title="Meta AI e outros sites" data-fn="cx_meta_ai">Meta AI e outros sites</a>
            <a className="bt bt-principal bt-pequeno" href={hrefDe("/navegador")}><ExternalLink className="ico ico-p" />Geração no navegador</a>
          </div>
        </div>
        <div className="cartao chaves cx-linhas cx-espaco">
          <span className="rotulo grupo-rotulo">Contas nos sites</span>
          <div className="cx-fn" data-fn="cx_flow">{linha("flow", 0)}</div>
          <div className="cx-fn" data-fn="cx_entrar_chatgpt">{linha("chatgpt", 1)}</div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="cx_veo"><span>Vídeo no Flow (Veo 3.1 lite): gasta crédito</span><span className="selo selo-breve">em breve</span></div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="ext_pro_lote"><span>Lote automático (versão pro): envia a lista de prompts sozinho</span><span className="selo selo-breve">em breve</span></div>
          <div className="cx-breve em-breve" aria-disabled="true" data-fn="nv_navegador_embutido"><span>Navegador do MOTOR MORPH, já com a extensão, minimizado</span><span className="selo selo-breve">em breve</span></div>
        </div>
      </section>

      <section className="secao" id="s-chaves" aria-labelledby="t-chaves" data-fn="cx_chaves">
        <Cab id="t-chaves" titulo="Serviços por chave" texto="Vozes, IAs e imagens que entram com uma chave de API. Abra a linha para colar, trocar, remover ou testar." />
        <div className="cartao chaves cx-linhas">
          <span className="rotulo grupo-rotulo">Imagens e vídeo</span>
          <div className="cx-fn" data-fn="cx_pollinations">{linha("pollinations", 0)}</div>
          <div className="cx-fn" data-fn="cx_heygen">{linha("heygen", 1)}</div>
          <span className="rotulo grupo-rotulo">Vozes por API</span>
          <div className="cx-fn" data-fn="cx_vozes_api">{linha("fish", 2)}{linha("elevenlabs", 3)}</div>
          <div className="cx-fn" data-fn="cx_voz_google">{linha("google_tts", 4)}</div>
          <div className="cx-fn" data-fn="cx_ai33">{linha("ai33", 5)}</div>
          {!estaFora("voz_nuvem") && <div className="cx-fn" data-fn="cx_edge_voz">{linha("edge", 6)}</div>}
          <span className="rotulo grupo-rotulo">IAs por chave</span>
          <div className="cx-fn" data-fn="cx_ias_api">
            <div className="cx-fn" data-fn="cx_openai_qualidade">{linha("openai", 7)}</div>
            <div className="cx-fn" data-fn="tempos_gemini"><div className="cx-fn" data-fn="cx_voz_gemini">{linha("gemini", 8)}</div></div>{linha("openrouter", 9)}<div className="cx-fn" data-fn="tempos_groq">{linha("groq", 10)}</div>
          </div>
        </div>
      </section>

      <section className="secao" id="s-quem" aria-labelledby="t-quem" data-fn="cx_quem_atende">
        <Cab id="t-quem" titulo="Quem atende cada área" texto="Quem faz cada parte da produção. Muda na hora e vale para os próximos vídeos." />
        <div className="cartao quem">
          <table className="tabela">
            <colgroup><col style={{ width: "30%" }} /><col style={{ width: "70%" }} /></colgroup>
            <thead><tr><th>Área</th><th>Quem atende</th></tr></thead>
            <tbody>
              {/* quem atende cada função hoje (só leitura, como na tela atual); trocar é no botão de baixo */}
              {((config.inteligencia && config.inteligencia.funcoes) || []).filter(f => !f.a_implementar && !fora.includes(f.id)).map(f => {
                const m = (f.efetiva || [])[0] || (f.id === "diretor" ? "" : config.modelo_llm);
                return <tr key={f.id}><td>{AREA[f.id] || f.nome}</td><td className="cx-quem-ia">{m ? NOME_IA[m] || m : "desligado"}</td></tr>;
              })}
              <tr><td title="Vale para o projeto que não escolheu a voz; a etapa Voz do projeto pode trocar">Voz (padrão)</td>
                <td><Seletor campo="voz_motor" valor={config.voz_motor || "vozlab"} rotulo="Quem atende a voz" aoMudar={mudar} /></td></tr>
              <tr><td>Imagens geradas</td>
                <td><Seletor campo="imagem_ia" valor={config.imagem_ia || "auto"} rotulo="Quem gera as imagens" aoMudar={mudar} data-fn="cx_imagem_externo" /></td></tr>
              <tr><td>Filmagem do YouTube</td>
                <td><Seletor campo="youtube" valor={config.youtube ? config.youtube_modo || "cc" : "off"} rotulo="Filmagem do YouTube" aoMudar={mudar} /></td></tr>
              <tr><td>Juiz visual</td>
                <td><Seletor campo="juiz_visual" valor={String(config.juiz_visual !== false)} rotulo="Juiz visual" aoMudar={mudar} /></td></tr>
            </tbody>
          </table>
          {["google_tts", "elevenlabs", "gemini_tts"].includes(config.voz_motor) && (
            <p className="texto-p">Com {{ google_tts: "o Google", gemini_tts: "o Gemini" }[config.voz_motor] || "a ElevenLabs"}, cada projeto escolhe a voz na etapa Voz. Se o projeto não tiver voz escolhida, a produção para e mostra um aviso; nunca troca de voz sozinha.</p>
          )}
          {config.voz_motor === "google_tts" && <AvisoGoogle />}
          {config.voz_motor === "gemini_tts" && <AvisoGemini />}
          <div className="fila cx-espaco">
            <a className="bt bt-pequeno" href={hrefDe("/inteligencia")} title="Roteiro, direção, busca e as outras funções">Trocar quem faz cada função</a>
            <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/conexoes/cerebros")}>IAs conectadas</a>
          </div>
        </div>
      </section>

      <section className="secao" id="s-motores" aria-labelledby="t-motores">
        <Cab id="t-motores" titulo="Motores no PC" texto="O que roda direto na sua máquina." />
        <div className="cartao chaves cx-linhas">
          <div className="cx-fn" data-fn="cx_motor_voz">{linha("vozlab", 0)}</div>
          <div className="cx-fn" data-fn="cx_whisper"><div className="cx-fn" data-fn="cx_whisper_modelo">{linha("whisper", 1)}</div></div>
          <div className="cx-fn" data-fn="cx_modelo_local">{linha("local", 2)}</div>
          <span className="rotulo grupo-rotulo">Programas de IA no PC</span>
          <div className="cx-fn" data-fn="cx_ias_programas">{linha("claude", 4)}{linha("opencode", 5)}{linha("antigravity", 6)}</div>
        </div>
      </section>

      <section className="secao" id="s-ias" aria-labelledby="t-ias">
        <Cab id="t-ias" titulo="Outras IAs no MOTOR MORPH" texto="Outras IAs podem usar o MOTOR MORPH por um plugue (a ligação MCP). Aqui você instala, confere e vê o que cada uma fez." />
        <OutrasIAs config={config} />
      </section>

      <p className="nota texto-p"><Lock className="ico ico-p" />As chaves ficam no config.json deste PC e nunca aparecem nesta tela nem nos pedidos à IA.</p>

      <AnimatePresence>
        {janela && janela.tipo === "chave" && (
          <JanelaChave key={"chave-" + janela.s.id} s={janela.s} config={config} aoFechar={() => setJanela(null)} aoPronto={t => pronto(janela.s, t)} />
        )}
      </AnimatePresence>
    </div>
  );
}

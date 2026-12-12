// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Copy, FolderOpen, Globe, Pause, Play, Search } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { hrefDe } from "../../rota.js";
import { Breve } from "./comuns.jsx";
import { abrirExtensoes, abrirPasta, copiar, haQuanto, navegadorDe, siteCurto, ultimaPasta, verificarExtensao } from "./dados.js";

// o passo 1 fala do navegador deste PC; sem a informação do servidor, cai no texto genérico
const Passo1 = ({ nav }) => {
  const { padrao, escolhido } = navegadorDe(nav);
  if (!escolhido) return <>No <strong>Chrome</strong>, <strong>Edge</strong> ou <strong>Brave</strong>, abra a página de extensões (<strong>chrome://extensions</strong>, <strong>edge://extensions</strong> ou <strong>brave://extensions</strong>).</>;
  const ehPadrao = !!padrao && padrao.serve && padrao.id === escolhido.id;
  return (
    <>
      {padrao && !padrao.serve
        ? <span data-fn="cx_navegador_deste_pc">O {padrao.nome}, que é o padrão deste PC, não aceita a extensão. Neste PC ela vai no <strong>{escolhido.nome}</strong>,</span>
        : <span data-fn="cx_navegador_deste_pc">No <strong>{escolhido.nome}</strong>{ehPadrao ? " (o navegador padrão deste PC)" : ""},</span>}
      {" "}abra <strong>{escolhido.extensoes}</strong> (digite ou cole na barra de endereço; o navegador não deixa o MOTOR MORPH abrir essa página por você).
    </>
  );
};

export const PassosExtensao = ({ nav }) => (
  <>
    <ol className="fl-passos">
      <li><Passo1 nav={nav} /></li>
      <li>Ligue o <strong>Modo do desenvolvedor</strong> (canto de cima, à direita).</li>
      <li>Clique em <strong>Carregar sem compactação</strong>. Na janela que abre, cole o caminho da pasta (<strong>Ctrl+V</strong>) na barra de cima, aperte <strong>Enter</strong> e clique em <strong>Selecionar pasta</strong>. Se preferir, arraste a pasta <strong>extensao</strong> para dentro da página de extensões.</li>
      <li>Abra um dos sites de geração (<strong>flow.google.com</strong>, <strong>chatgpt.com</strong>, <strong>meta.ai</strong> e outros) e entre na sua conta lá mesmo (o MOTOR MORPH nunca vê a senha).</li>
      <li>Clique no ícone do <strong>MOTOR MORPH Hub</strong> na barra do navegador, cole o código desta instalação e ligue <strong>Atender o MOTOR MORPH</strong>. Aceite o risco em Geração no navegador.</li>
    </ol>
    <p className="texto-p fl-alerta">Gerar em massa pode ir contra as regras dos sites de geração (Flow, ChatGPT, Meta AI e outros) e travar a conta. O ritmo padrão é o seguro.</p>
  </>
);

// quem não é técnico não sabe o que fazer quando a extensão não fala com o MOTOR MORPH: o passo a passo fica na tela
const ExtensaoParada1 = ({ nav }) => {
  const { escolhido } = navegadorDe(nav);
  return escolhido
    ? <>No <strong>{escolhido.nome}</strong> (o navegador deste PC), abra <strong>{escolhido.extensoes}</strong>.</>
    : <>No navegador onde ela está, abra <strong>edge://extensions</strong> (Edge), <strong>brave://extensions</strong> (Brave) ou <strong>chrome://extensions</strong> (Chrome).</>;
};

const ExtensaoParada = ({ nav }) => (
  <div className="fl-parada" role="status" data-fn="cx_extensao_viva">
    <p className="fl-alerta">A extensão não está falando com o MOTOR MORPH. Faça na ordem:</p>
    <ol className="fl-passos">
      <li><ExtensaoParada1 nav={nav} /></li>
      <li>Ache o cartão <strong>MOTOR MORPH Hub</strong>. Ele tem que estar <strong>ligado</strong> (o Edge oferece desligar as extensões do modo de desenvolvedor quando abre: não aceite) e carregado da pasta que o botão <strong>Mostrar a pasta da extensão</strong> mostra. Se for de outra pasta (de uma versão antiga), clique em <strong>Remover</strong> e depois em <strong>Carregar sem compactação</strong> com esta pasta.</li>
      <li>Numa janela comum (não anônima nem InPrivate), abra <strong>flow.google.com</strong> e aperte <strong>F5</strong>. No canto de baixo, à direita, aparece o quadro <strong>MOTOR MORPH · GOOGLE FLOW</strong>.</li>
      <li>Clique no ícone do <strong>MOTOR MORPH Hub</strong> na barra do navegador. Se ele pedir o código: clique em <strong>Conectar a extensão</strong>, copie o código, cole lá e ligue <strong>Atender o MOTOR MORPH</strong>.</li>
      <li>Espere 15 s: a linha da extensão muda para <strong>conectada · há X s</strong>. Ainda nada: no cartão da extensão clique em <strong>service worker</strong> e mande ao suporte o que estiver em vermelho.</li>
    </ol>
  </div>
);

export function BotaoPastaExtensao({ avisar }) {
  const [abrindo, setAbrindo] = useState(false);
  const abrir = async () => {
    setAbrindo(true);
    try { await abrirPasta("extensao"); } catch (x) { avisar(x.message || String(x), "erro"); } finally { setAbrindo(false); }
  };
  return (
    <button type="button" className="bt bt-pequeno bt-fantasma" onClick={abrir} disabled={abrindo} data-fn="cx_extensao">
      <FolderOpen className="ico ico-p" />{abrindo ? "Abrindo…" : "Mostrar a pasta da extensão"}
    </button>
  );
}

const SELO_EXT = { ok: ["selo selo-ok", "instalada"], atencao: ["selo selo-atraso", "atenção"], falta: ["selo selo-breve", "não achei"] };

function ResultadoExtensao({ r }) {
  const [classe, texto] = SELO_EXT[r.estado] || SELO_EXT.falta;
  return (
    <div className="pilha" role="status">
      <p className="texto-p"><span className={classe}>{texto}</span> {r.resumo}</p>
      {(r.achadas || []).map((a, i) => (
        <p key={i} className="texto-p">
          {a.navegador} ({a.perfil}): {a.ligada ? "ligada" : "desligada"}{a.versao ? `, versão ${a.versao}` : ""},{" "}
          {a.desta_pasta ? "desta instalação" : `da pasta ${a.pasta || "que não existe mais"}`}
        </p>
      ))}
      {(r.nao_lidos || []).length > 0 && <p className="texto-p">Não consegui ler: {r.nao_lidos.join(", ")}.</p>}
    </div>
  );
}

// a pessoa vê de antemão se a extensão já está no navegador, sem abrir nada
export function CarregarExtensao({ nav, avisar, aoVerificar }) {
  const { instalados, escolhido } = navegadorDe(nav);
  const [sel, setSel] = useState("");
  const [res, setRes] = useState(null);
  const [lendo, setLendo] = useState(false);
  const alvo = instalados.find(i => i.id === sel) || escolhido;
  const pasta = nav && nav !== "erro" && nav.extensao ? nav.extensao.pasta : "";
  const verificar = useCallback(async silencioso => {
    setLendo(true);
    try { const r = await verificarExtensao(); setRes(r); if (aoVerificar) aoVerificar(r); }
    catch (x) { if (!silencioso) avisar(x.message || String(x), "erro"); } finally { setLendo(false); }
  }, [avisar, aoVerificar]);
  useEffect(() => { verificar(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- confere uma vez só ao aparecer
  const copiarPasta = () => copiar(pasta).then(() => avisar("Caminho da pasta copiado: em Carregar sem compactação, cole na barra de cima (Ctrl+V), Enter e Selecionar pasta."), x => avisar(x.message || String(x), "erro"));
  // o navegador não deixa abrir a página de extensões por fora: abre a janela e deixa o endereço copiado para colar
  const abrirNav = async () => {
    let copiado = true;
    try { await copiar(alvo.extensoes); } catch { copiado = false; }
    try {
      await abrirExtensoes(alvo.id);
      avisar(`Janela do ${alvo.nome} aberta. ` + (copiado ? "O endereço das extensões já está copiado: cole na barra de cima (Ctrl+V) e aperte Enter."
        : `Digite ${alvo.extensoes} na barra de cima e aperte Enter.`));
    } catch (x) { avisar(x.message || String(x), "erro"); }
  };
  return (
    <div className="pilha">
      {alvo ? (
        <>
          <p className="texto-p"><span data-fn="cx_navegador_deste_pc">Navegador deste PC: <strong>{alvo.nome}</strong></span></p>
          {instalados.length > 1 && (
            <label className="fila texto-p">Navegador
              <select className="campo" value={alvo.id} onChange={ev => setSel(ev.target.value)}>
                {instalados.map(i => <option key={i.id} value={i.id}>{i.nome}{i.padrao ? " (padrão)" : ""}</option>)}
              </select>
            </label>
          )}
        </>
      ) : nav && nav !== "erro" && <p className="texto-p">Não achei um navegador compatível (Chrome, Edge, Brave, Opera ou Vivaldi) neste PC.</p>}
      <div className="fila">
        {alvo && <button type="button" className="bt bt-pequeno" onClick={abrirNav} data-fn="cx_extensao_carregar"><Globe className="ico ico-p" />1. Abrir o {alvo.nome} e copiar o endereço das extensões</button>}
        <button type="button" className="bt bt-pequeno" onClick={copiarPasta} disabled={!pasta} data-fn="cx_extensao_carregar"><Copy className="ico ico-p" />2. Copiar o caminho da pasta</button>
        <BotaoPastaExtensao avisar={avisar} />
        <button type="button" className="bt bt-pequeno" onClick={() => verificar(false)} disabled={lendo} data-fn="cx_extensao_verificar">
          <Search className="ico ico-p" />{lendo ? "Verificando…" : "Verificar extensão instalada"}
        </button>
      </div>
      {res && <ResultadoExtensao r={res} />}
      <p className="texto-p">O MOTOR MORPH lê só a lista de extensões do navegador, neste PC; nada sai daqui.</p>
    </div>
  );
}

export function NavConexao({ e, ocupado, aoPausar, aoConectar }) {
  const ext = e.extensao || {};
  const viva = !!ext.vista && Date.now() / 1000 - ext.vista < 60;
  const vista = viva ? `conectada · ${haQuanto(ext.vista)}` : ext.vista ? `sem sinal ${haQuanto(ext.vista)}` : "ainda não conectada";
  const f = e.flow || {};
  const loginFlow = f.login_ok_em ? `Login conferido ${haQuanto(f.login_ok_em)}.` : f.falha_em ? `Não deu ${haQuanto(f.falha_em)}: ${f.falha_msg || "o login não pegou"}` : "Login ainda não conferido.";
  return (
    <section className="cartao" aria-label="Conexão com o navegador">
      <div className="cartao-cab fl-quebra">
        <div className="fl-cab-titulo">
          <span className="fl-pend-ico"><Globe className="ico" /></span>
          <div className="fl-min">
            <h2 className="titulo-secao">Extensão</h2>
            <p className="texto-p reticencias" role="status" data-fn="cx_extensao_viva">{vista}</p>
          </div>
        </div>
        <span className={viva ? "selo selo-ok" : "selo selo-atraso"}>
          <span className={viva ? "ponto" : "ponto atraso"} />MOTOR MORPH Hub {viva ? "conectado" : "sem sinal"}
        </span>
      </div>
      <div className="pilha">
        <dl className="fl-dados">
          <div><dt>Situação</dt><dd className={viva ? "fl-ok" : "fl-at"}>{vista}</dd></div>
          {ext.vista && ext.versao_pasta && ext.versao !== ext.versao_pasta && <div><dt>Versão</dt><dd className="fl-at">{ext.versao || "antiga"} no navegador, {ext.versao_pasta} na pasta: clique na seta de recarregar no cartão da extensão</dd></div>}
          <div><dt>Último site</dt><dd>{siteCurto(ext.site)}</dd></div>
          <div><dt>Aceite do risco</dt><dd className={e.aceite ? "fl-ok" : "fl-at"}>{e.aceite ? "sim" : "falta aceitar"}</dd></div>
          <div><dt>Pasta Downloads</dt><dd title={e.downloads || ""}>{ultimaPasta(e.downloads) || "—"}</dd></div>
        </dl>
        {!viva && <ExtensaoParada nav={e} />}
        <div className="fila">
          <button type="button" className={viva ? "bt bt-fantasma bt-pequeno" : "bt bt-principal bt-pequeno"} onClick={aoConectar} data-fn="fi_navegador">{viva ? "Ver a conexão" : "Conectar a extensão"}</button>
          <button type="button" className="bt bt-pequeno" onClick={aoPausar} disabled={!!ocupado} data-fn="fi_pausada">
            {e.pausado ? <><Play className="ico ico-p" />Continuar</> : <><Pause className="ico ico-p" />Pausar tudo</>}
          </button>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Um navegador do MOTOR MORPH com a extensão já carregada ainda não existe" data-fn="nv_navegador_embutido">
            Abrir o Navegador do MOTOR MORPH <Breve />
          </button>
        </div>
        <div className="fl-grade">
          <div className="fl-bloco">
            <span className="rotulo">Flow</span>
            <span className="texto-p">{loginFlow}</span>
            <div className="fl-bloco-pe">
              <a className="bt bt-pequeno" href={hrefDe("/conexoes")} data-fn="cx_entrar_flow">Entrar no Flow e conferir login</a>
            </div>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Pronto e desligado: gasta crédito" data-fn="cx_veo">
              Vídeo pelo Veo 3.1 lite <Breve />
            </button>
          </div>
          <div className="fl-bloco">
            <span className="rotulo">ChatGPT</span>
            <span className="texto-p">A situação do login ainda não disponível aqui.</span>
            <div className="fl-bloco-pe">
              <a className="bt bt-pequeno" href={hrefDe("/conexoes")} data-fn="cx_entrar_chatgpt">Entrar no ChatGPT</a>
            </div>
          </div>
          <div className="fl-bloco">
            <span className="rotulo">Meta AI</span>
            <span className="fl-bloco-titulo"><span className="selo">ainda não testado</span></span>
            <div className="fl-bloco-pe">
              <span className="texto-p reticencias">meta.ai</span>
              <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/conexoes")} data-fn="cx_meta_ai">Ver em Conexões</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// o código liga a extensão a esta instalação: ele é copiado sem nunca aparecer na tela
export function JanelaConectar({ nav, codigo, avisar, aoFechar }) {
  const copiarCodigo = () => copiar(codigo).then(() => avisar("Código copiado. Cole no ícone do MOTOR MORPH Hub."), x => avisar(x.message || String(x), "erro"));
  return (
    <Janela titulo="Conectar a extensão (uma vez só)" aoFechar={aoFechar}
      pe={<button type="button" className="bt bt-principal" onClick={aoFechar}>Pronto</button>}>
      <div className="pilha">
        <PassosExtensao nav={nav} />
        <CarregarExtensao nav={nav} avisar={avisar} />
        <div className="fila">
          <strong>Código desta instalação:</strong>
          <span data-fn="ext_porta_livre">
            <button type="button" className="bt bt-pequeno" onClick={copiarCodigo} disabled={!codigo} data-fn="fi_navegador">
              <Copy className="ico ico-p" />Copiar o código
            </button>
          </span>
          <span className="texto-p">O código já leva a porta deste MOTOR MORPH.</span>
          {!codigo && <span className="texto-p">O código ainda não está disponível.</span>}
        </div>
        <p className="texto-p">O código não aparece na tela de propósito. Cole no ícone do MOTOR MORPH Hub, na barra do navegador. Sem ele, o MOTOR MORPH não entrega nada a nenhuma extensão: outra extensão do navegador fica sem os seus projetos.</p>
      </div>
    </Janela>
  );
}

export function JanelaLer({ aoFechar }) {
  return (
    <Janela titulo="Geração no navegador: o que acontece" aoFechar={aoFechar}
      pe={<button type="button" className="bt bt-principal" onClick={aoFechar}>Entendi</button>}>
      <div className="pilha">
        <p className="fl-texto">A extensão é do MOTOR MORPH e fica no seu navegador. Ela só funciona nos sites de geração e só fala com o MOTOR MORPH neste computador (127.0.0.1). Não lê senha e não guarda dado da sua conta. Só envia sozinha com “Atender o MOTOR MORPH” ligado, ou quando você aperta Iniciar na fila dela.</p>
        <p className="fl-texto">Os sites podem não gostar de automação: use com moderação. Se o site pedir verificação de robô ou avisar de limite, a extensão para tudo e espera o seu "Iniciar". Os créditos gastos são da sua conta.</p>
      </div>
    </Janela>
  );
}

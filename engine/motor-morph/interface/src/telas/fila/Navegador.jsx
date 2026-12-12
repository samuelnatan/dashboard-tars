// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Info, Play, ShieldAlert } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { Erro, Recolhivel } from "./comuns.jsx";
import { CarregarExtensao, JanelaConectar, JanelaLer, NavConexao, PassosExtensao } from "./NavConexao.jsx";
import { Lote, NavPedidos } from "./NavPedidos.jsx";
import { AbasFila, Topo } from "./Topo.jsx";
import { cap, codigoDe, gravarNavegador, lerEstado, lerNavegador } from "./dados.js";
import "../../estilo/fila.css";

const SUB = "As cenas de imagem gerada viram pedidos para gerar no site, na sua conta. O resultado volta para a cena certa. Você acompanha aqui dentro.";
// o vídeo escolhido fica guardado enquanto o MOTOR MORPH está aberto, como na tela atual
let escolhido = null;

export default function Navegador({ fila }) {
  const avisar = useAvisar();
  const [e, setE] = useState(null);
  const [erro, setErro] = useState("");
  const [proj, setProj] = useState(escolhido);
  const [ocupado, setOcupado] = useState("");
  const [janela, setJanela] = useState("");
  const ler = useCallback(async () => {
    try { setE(await lerNavegador()); setErro(""); } catch (x) { setErro(x.message || String(x)); }
  }, []);
  useEffect(() => {
    ler();
    // só leitura: a situação da extensão muda sozinha
    const t = setInterval(() => { if (!document.hidden) ler(); }, 10000);
    return () => clearInterval(t);
  }, [ler]);

  const esperando = lerEstado(fila && fila.dados).esperando;
  const gravar = async (qual, campos) => {
    setOcupado(qual);
    try { await gravarNavegador(typeof campos === "function" ? await campos() : campos); await ler(); }
    catch (x) { avisar(x.message || String(x), "erro"); }
    finally { setOcupado(""); }
  };
  const pausar = () => gravar("pausar", async () => ({ navegador_pausado: !(await lerNavegador()).pausado, navegador_verificacao: "" }));
  const escolher = v => { escolhido = v; setProj(v); };

  const ps = (e && e.projetos) || [];
  const nome = ps.some(x => x.nome === proj) ? proj : ps.length ? ps[0].nome : null;
  const p = ps.find(x => x.nome === nome) || null;

  return (
    <div className="conteudo fl-tela">
      <Topo titulo="Geração no navegador" selo={<span className="selo">extensão própria do MOTOR MORPH</span>} sub={SUB} faixa="manda as cenas de imagem para gerar no site, na sua conta, com a extensão do navegador, e mostra o que voltou. Aqui você liga a extensão e aceita o risco." />
      <AbasFila atual="navegador" esperando={esperando} />
      {erro && <Erro texto="Não deu para ler a geração no navegador" msg={erro} aoTentar={ler} />}
      {!e ? (!erro && <p className="texto-p" role="status">Lendo a geração no navegador…</p>) : (
        <>
          <section className="cartao fl-risco" aria-label="Por sua conta e risco">
            <div className="cartao-cab">
              <div className="fl-cab-titulo"><ShieldAlert className="ico" /><h2 className="titulo-secao">Por sua conta e risco</h2></div>
            </div>
            <div className="pilha">
              <p className="fl-texto">A extensão usa a sua conta nos sites de geração (Flow, ChatGPT, Meta AI e outros) no seu navegador. Esses sites podem não permitir automação: <strong>gerar em massa (o modo lote) pode ir contra as regras do ChatGPT e do Meta e travar a sua conta.</strong> O ritmo padrão (um pedido por vez, com espera de 30 a 45 s entre eles; nunca menos de 15 s) é o seguro. Os créditos gastos são seus. O MOTOR MORPH nunca guarda a sua senha.</p>
              <div className="fila">
                <label className="fl-chave">
                  <input type="checkbox" role="switch" checked={!!e.aceite} disabled={!!ocupado}
                    onChange={() => gravar("aceite", { navegador_aceite: !e.aceite })} data-fn="fi_risco" />
                  <span>Entendi e aceito usar por minha conta e risco</span>
                </label>
                <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setJanela("ler")}>Ler mais</button>
              </div>
            </div>
          </section>

          {e.verificacao && (
            <div className="fl-aviso-pausa" role="status" data-fn="fi_pausada">
              <ShieldAlert className="ico" />
              <div className="fl-min">
                <p className="linha-titulo">Fila pausada</p>
                <p className="linha-meta fl-quebra-texto">{cap(e.verificacao)}. Se o aviso veio do site (verificação, atividade incomum ou limite), a cena da produção espera até 5 min e depois usa a reserva. Nos outros casos, ela usa a reserva na hora.</p>
              </div>
              <button type="button" className="bt bt-pequeno" disabled={!!ocupado}
                onClick={() => gravar("continuar", { navegador_pausado: false, navegador_verificacao: "" })}>
                <Play className="ico ico-p" />{ocupado === "continuar" ? "Continuando…" : "Continuar"}
              </button>
            </div>
          )}

          <NavConexao e={e} ocupado={ocupado} aoPausar={pausar} aoConectar={() => setJanela("conectar")} />
          <NavPedidos ps={ps} p={p} aoEscolher={escolher} aoLer={ler} avisar={avisar} />
          <Lote />

          <Recolhivel data-fn="fi_navegador" aria-label="Geração no navegador: o que acontece" icone={<Info className="ico" />}
            titulo="Geração no navegador: o que acontece" resumo="Como as imagens saem do site e chegam ao seu vídeo">
            <p className="fl-texto">Como ela trabalha: um pedido por vez, com uma espera sorteada entre os dois tempos que você escolhe na extensão (de fábrica, 30 a 45 s; nunca menos de 15 s, e abaixo de 30 s a extensão pede o seu "Estou ciente"). Com <strong>Atender o MOTOR MORPH</strong> ligado (no ícone do MOTOR MORPH Hub, na barra do navegador) ela pega os pedidos da produção e, se você escolher, as cenas de um projeto: escolhe no site Imagem ou Vídeo e a proporção, envia e devolve o resultado para a cena. A cada 30 entregas seguidas ela faz uma pausa. Se aparecer verificação de robô, atividade incomum ou aviso de limite, ela para e espera você resolver.</p>
            <PassosExtensao nav={e} />
            <div className="fila">
              <button type="button" className="bt bt-pequeno" onClick={() => setJanela("conectar")} data-fn="fi_navegador">Conectar a extensão (uma vez só)</button>
              <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setJanela("ler")}>Ler mais</button>
            </div>
            <CarregarExtensao nav={e} avisar={avisar} />
          </Recolhivel>
        </>
      )}
      <AnimatePresence>
        {janela === "conectar" && <JanelaConectar key="conectar" nav={e} codigo={codigoDe(e)} avisar={avisar} aoFechar={() => setJanela("")} />}
        {janela === "ler" && <JanelaLer key="ler" aoFechar={() => setJanela("")} />}
      </AnimatePresence>
    </div>
  );
}

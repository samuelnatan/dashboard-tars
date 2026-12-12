// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { CircleCheck, Copy, LogIn, TriangleAlert, Wand2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { entrar } from "../cerebro/dados.js";
import { hrefDe } from "../../rota.js";
import { copiarComando, deixarTudoPronto, instalarClaude, lerPreparo, testarMinhaIA } from "./dados.js";

const OFERTA = "Você só precisa de UMA IA de texto. É grátis: usa a sua assinatura, o MOTOR MORPH não cobra.";

// Faixa da tela Início: lê GET /api/preparo (nunca chama IA). Cada ação que gasta cota ou instala algo só roda depois do clique
// e de uma confirmação escrita; nada é baixado escondido e nenhuma senha passa por aqui.
export default function FaixaPreparo() {
  const avisar = useAvisar();
  const [p, setP] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [confirma, setConfirma] = useState(null); // "claude" | "auto"
  const [ocupado, setOcupado] = useState("");
  const [resumo, setResumo] = useState(null);
  const recarregar = useCallback(() => lerPreparo().then(setP).catch(() => {}), []);
  useEffect(() => { recarregar(); }, [recarregar]);
  // instalar e entrar acontecem fora daqui (janela do PowerShell, janela da IA): com os passos abertos, confere de 5 em 5 s
  const esperando = aberto && p && !p.pronto;
  useEffect(() => {
    if (!esperando) return undefined;
    const t = setInterval(recarregar, 5000);
    return () => clearInterval(t);
  }, [esperando, recarregar]);
  if (!p) return null;

  const rodar = async (nome, fazer) => {
    setOcupado(nome);
    try { await fazer(); } catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setOcupado(""); setConfirma(null); recarregar(); }
  };
  const ia = (p.itens || []).find(i => i.id === "ia") || {};
  const alvo = (ia.ias || []).find(i => i.instalada && i.estado !== "ok");
  // placa fora do mínimo (o instalador gravou): vem antes de tudo e nunca some atrás do "tudo pronto"
  const placa = (p.itens || []).find(i => i.id === "placa");
  const faixaPlaca = placa && (
    <section className="aviso-movimento preparo" role="alert" aria-label="A placa de vídeo" data-fn="preparo_placa_fora_do_minimo">
      <TriangleAlert className="ico ico-p" aria-hidden="true" />
      <span><strong>{placa.titulo}</strong> {placa.msg}</span>
      <a className="bt bt-pequeno bt-principal" href={hrefDe("/ajustes?secao=sistema")}>Ver os requisitos</a>
    </section>
  );

  if (p.pronto) return (
    <div className="aviso-movimento preparo-ok" role="status" data-fn="preparo_faixa_inicio">
      <CircleCheck className="ico ico-p" aria-hidden="true" /><span>Tudo pronto para produzir.{ia.fora ? " " + ia.fora : ""}</span>
    </div>
  );

  if (ia.estado === "ok") return faixaPlaca; // IA respondendo; se não é a placa, p.pronto já foi tratado acima

  // a IA respondeu, mas a escolha da tela manda o roteiro ou a direção para outra: o conserto é escolher o Automático
  if (ia.passo === "escolher") return (
    <>{faixaPlaca}
    <section className="aviso-movimento preparo" aria-label="O que falta para produzir" data-fn="preparo_faixa_inicio">
      <TriangleAlert className="ico ico-p" aria-hidden="true" />
      <span><strong>Falta escolher a IA de texto</strong> {ia.msg}</span>
      <a className="bt bt-pequeno bt-principal" href={hrefDe("/inteligencia")}>Abrir IA de texto</a>
    </section></>
  );

  return (
    <>{faixaPlaca}
    <section className="aviso-movimento preparo" aria-label="O que falta para produzir" data-fn="preparo_faixa_inicio">
      <TriangleAlert className="ico ico-p" aria-hidden="true" />
      <span><strong>Falta conectar uma IA</strong> <span data-fn="instalador_aviso_ia_final">O MOTOR MORPH está instalado, mas falta conectar uma IA de texto para escrever e dirigir os vídeos.</span> {ia.dica ? ia.dica + " " : ""}{OFERTA}</span>
      <button type="button" className="bt bt-pequeno bt-principal" onClick={() => setAberto(a => !a)} aria-expanded={aberto}>Resolver</button>
      <button type="button" className="bt bt-pequeno" onClick={() => setConfirma("auto")} disabled={!!ocupado} data-fn="preparo_deixar_tudo_pronto">
        <Wand2 className="ico ico-p" aria-hidden="true" />Deixar tudo pronto para mim</button>

      {confirma === "auto" && (
        <div className="preparo-caixa" role="alert">
          <p>Vou ajustar o MOTOR MORPH a este computador (o mesmo do botão Pegar leve, em Ajustes) e testar as IAs de texto que já estão instaladas.
            Cada teste gasta um pouquinho da cota da sua IA. Nada é instalado nem baixado.</p>
          <button type="button" className="bt bt-pequeno bt-principal" disabled={!!ocupado}
            onClick={() => rodar("auto", async () => setResumo(await deixarTudoPronto()))}>{ocupado === "auto" ? "Testando…" : "Sim, deixar pronto"}</button>
          <button type="button" className="bt bt-pequeno" onClick={() => setConfirma(null)}>Cancelar</button>
        </div>
      )}
      {resumo && (
        <div className="preparo-caixa" role="status">
          <p>{(resumo.pegar_leve.mudou || []).length ? "Ajustes feitos: " + resumo.pegar_leve.mudou.map(m => `${m.chave} (era ${m.antes ?? "vazio"})`).join("; ") + ". " + resumo.pegar_leve.desfazer
            : resumo.pegar_leve.erro || "Este computador já estava ajustado."}</p>
          <p>{(resumo.resumo || []).join(" · ") || "Nenhuma IA de texto instalada para testar."}</p>
        </div>
      )}

      {aberto && (
        <div className="preparo-cartoes">
          <div className="preparo-cartao">
            <b>Instalar o Claude</b>
            <span>Instalador oficial. {OFERTA}</span>
            {confirma === "claude" ? (
              <>
                <span>Vou abrir uma janela do PowerShell que baixa o Claude do endereço oficial https://claude.ai/install.ps1. Você acompanha tudo na janela.</span>
                <button type="button" className="bt bt-pequeno bt-principal" disabled={!!ocupado}
                  onClick={() => rodar("claude", async () => avisar((await instalarClaude()).msg))}>Sim, abrir a janela</button>
                <button type="button" className="bt bt-pequeno" onClick={() => setConfirma(null)}>Cancelar</button>
              </>
            ) : <button type="button" className="bt bt-pequeno" onClick={() => setConfirma("claude")} data-fn="instalar_claude_botao">Instalar o Claude</button>}
          </div>
          <div className="preparo-cartao">
            <b>Prefere o ChatGPT?</b>
            <span>Copie o comando, cole numa janela do PowerShell e aperte Enter. Depois clique em Entrar na minha conta.</span>
            <code>{p.comando_codex}</code>
            <button type="button" className="bt bt-pequeno" onClick={() => copiarComando(p.comando_codex).then(() => avisar("Comando copiado."), e => avisar("Não deu para copiar: " + e.message, "erro"))}
              data-fn="codex_comando_copiar"><Copy className="ico ico-p" aria-hidden="true" />Copiar comando</button>
          </div>
          <div className="preparo-cartao">
            <b>Já instalou?</b>
            <span>Entre com a sua conta na janela da própria IA. O MOTOR MORPH nunca pede nem guarda a sua senha.</span>
            <button type="button" className="bt bt-pequeno" disabled={!alvo || !!ocupado} title={alvo ? undefined : "Instale uma IA primeiro"}
              onClick={() => rodar("entrar", async () => { await entrar(alvo.programa, avisar); })}><LogIn className="ico ico-p" aria-hidden="true" />Entrar na minha conta</button>
            <button type="button" className="bt bt-pequeno" disabled={!alvo || !!ocupado} title={alvo ? undefined : "Instale uma IA primeiro"}
              onClick={() => rodar("testar", async () => { const r = await testarMinhaIA(alvo.programa); avisar(r.msg, r.ok ? undefined : "erro"); })}>
              {ocupado === "testar" ? "Testando…" : "Testar minha IA (gasta um pouquinho da cota)"}</button>
          </div>
        </div>
      )}
    </section></>
  );
}

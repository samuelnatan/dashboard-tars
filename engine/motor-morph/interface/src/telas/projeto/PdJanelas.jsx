// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { SEM_IA, seg } from "./comum.js";
import { DESDE, corrigirCena, lerRevisao, navegador, revisar, trocarCena } from "./dadosProducao.js";
import { DoisToques } from "./PdPecas.jsx";
import PedidoCena from "../linha/PedidoCena.jsx";

const Cancelar = ({ aoFechar, texto = "Cancelar" }) => <button type="button" className="bt bt-fantasma" onClick={aoFechar}>{texto}</button>;

// a pergunta de produzir: o que gasta e o que vai faltar no vídeo
export function JanelaRetomar({ p, titulo, texto, ocupado, aoFechar, aoConfirmar }) {
  const antes = p.antes_de_produzir || [];
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={<><Cancelar aoFechar={aoFechar} />
      <button type="button" className="bt bt-principal" disabled={ocupado} onClick={aoConfirmar}>{ocupado ? "Começando…" : "Sim, começar"}</button></>}>
      {texto && <p className="texto-p">{texto}</p>}
      <p className="texto-p">Usa a placa de vídeo e a IA.{navegador(p)}</p>
      {antes.length > 0 && (
        <div className="proj-aviso pd-antes" data-fn="conferencia_antes_produzir">
          <Info className="ico ico-p" />
          <div><p><strong>Antes de produzir, confira:</strong></p><ul>{antes.map((x, i) => <li key={i}>{x}{x.startsWith(SEM_IA) && <> <a className="bt bt-pequeno" href={hrefDe("/")} data-fn="aviso_antes_de_produzir_sem_ia">Conectar uma IA de texto</a></>}</li>)}</ul></div>
        </div>
      )}
    </Janela>
  );
}

// refaz um bloco a partir da etapa escolhida (também a "outra prévia" do bloco 1)
export function JanelaRefazer({ titulo, texto, botao, semMontagem, ocupado, aoFechar, aoConfirmar }) {
  const opcoes = semMontagem ? DESDE.filter(([d]) => d !== "montagem") : DESDE;
  const [desde, setDesde] = useState(opcoes[0][0]);
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={<><Cancelar aoFechar={aoFechar} />
      <button type="button" className="bt bt-principal" disabled={ocupado} onClick={() => aoConfirmar(desde)}>{botao}</button></>}>
      <p className="texto-p">{texto}</p>
      <fieldset className="pd-desde">
        <legend className="rotulo">Refazer desde</legend>
        {opcoes.map(([d, n]) => (
          <label key={d} className="pd-desde-op">
            <input type="radio" name="pd-desde" value={d} checked={desde === d} onChange={() => setDesde(d)} /><span>{n}</span>
          </label>
        ))}
      </fieldset>
    </Janela>
  );
}

// corrige uma cena que a revisão apontou e monta de novo (o resto é reaproveitado)
export function JanelaCorrigir({ id, p, titulo, aoFechar, aoFeito }) {
  const avisar = useAvisar();
  const [r, setR] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ler = useCallback(() => {
    setErro(""); setR(null);
    lerRevisao(id).then(setR).catch(e => setErro(e.message || String(e)));
  }, [id]);
  useEffect(() => { ler(); }, [ler]);
  const achados = r ? (r.achados || []).filter(a => a.corrigir) : [];
  const fazer = async (fn, msg) => {
    setOcupado(true);
    try { const x = await fn(); avisar(msg(x)); aoFechar(); aoFeito(); } catch (e) { avisar(e.message || String(e), "erro"); } finally { setOcupado(false); }
  };
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} pe={<Cancelar aoFechar={aoFechar} texto="Fechar" />}>
      {erro ? (
        <div className="pd-erro" role="alert"><p>Não deu para ler a revisão: {erro}</p><button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button></div>
      ) : !r ? <p className="texto-p" role="status">Carregando os apontamentos da revisão…</p> : (
        <>
          {r.desatualizada && <p className="texto-p pd-at">A revisão é de uma versão anterior do vídeo.</p>}
          {achados.length ? (
            <>
              <p className="texto-p">Corrige só a cena apontada e monta de novo (o resto é reaproveitado). Usa a placa de vídeo.</p>
              <ul className="pd-lista">
                {achados.map((a, i) => (
                  <li key={i} className="pd-lista-item">
                    <div><b>Cena {a.cena + 1} · {(r.rotulos || {})[a.categoria] || a.categoria}</b><small>{a.evidencia} → {a.acao}</small></div>
                    <DoisToques className="bt bt-pequeno" data-fn="pr_corrigir_bloco" sim="Sim, corrigir" aviso={`Corrigir a cena ${a.cena + 1} e montar de novo?`} disabled={ocupado}
                      aoConfirmar={() => fazer(() => corrigirCena(id, a.cena, a.corrigir), x => (x && x.feito) || "Correção começou.")}>Corrigir</DoisToques>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="texto-p">{r.achados ? "A revisão automática não apontou nada que dê para corrigir sozinho. Para trocar o material, use “Trocar uma cena”." : "A revisão automática ainda não rodou para este vídeo."}</p>
              <DoisToques className="bt bt-pequeno" data-fn="pr_conferir" title={p.video ? "Confere o vídeo com medidas e com a IA" : "Monte o vídeo primeiro"}
                disabled={!p.video || ocupado} sim="Sim, conferir" aviso="Usa a placa de vídeo e a IA nos trechos em dúvida."
                aoConfirmar={() => fazer(() => revisar(id), () => "Conferência começou; os apontamentos aparecem aqui quando terminar.")}>Conferir o vídeo agora</DoisToques>
            </>
          )}
        </>
      )}
    </Janela>
  );
}

// material seu no lugar da mídia de uma cena: só ela é renderizada de novo
export function JanelaTrocar({ id, p, n0, aoFechar, aoFeito }) {
  const avisar = useAvisar();
  const cenas = p.cenas || [];
  const [n, setN] = useState(String(n0 != null ? n0 : cenas[0] ? cenas[0].n : 0));
  const [arquivo, setArquivo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    if (!arquivo) { avisar("Escolha o arquivo da cena.", "erro"); return; }
    setEnviando(true);
    try {
      await trocarCena(id, +n, arquivo);
      avisar(`Cena ${+n + 1} trocada. Entra na próxima montagem (Continuar a produção).`);
      aoFechar(); aoFeito();
    } catch (e) { avisar(e.message || String(e), "erro"); } finally { setEnviando(false); }
  };
  return (
    <Janela titulo="Trocar uma cena" aoFechar={aoFechar} pe={<><Cancelar aoFechar={aoFechar} />
      <button type="button" className="bt bt-principal" data-fn="pr_trocar_cena" disabled={enviando || !arquivo} onClick={enviar}>{enviando ? "Enviando…" : "Trocar pelo arquivo"}</button></>}>
      <p className="texto-p">Escolha a cena. Depois escreva o que quer nela (a Motor MORPH propõe e você confirma) ou mande uma imagem (JPG, PNG, WEBP) ou um vídeo seu. Só essa cena é refeita.</p>
      <label className="pd-campo"><span>Cena</span>
        <select className="campo" value={n} onChange={ev => setN(ev.target.value)}>
          {cenas.map(c => <option key={c.n} value={c.n}>{c.n + 1} · {seg(c.ini)}–{seg(c.fim)} · {(c.fala || "").slice(0, 60)}</option>)}
        </select>
      </label>
      <PedidoCena key={n} data-fn="pd_pedido_cena" id={id} n={+n} desligado={enviando || p.estado === "rodando"} avisar={avisar}
        aoFeito={f => { avisar(f + ". Acompanhe aqui na Produção."); aoFechar(); aoFeito(); }} />
      <label className="pd-campo"><span>Ou mande um arquivo seu</span>
        <input type="file" accept="image/*,video/*" onChange={ev => setArquivo((ev.target.files && ev.target.files[0]) || null)} />
      </label>
    </Janela>
  );
}

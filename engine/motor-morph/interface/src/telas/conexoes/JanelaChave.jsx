// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { lerModelos, remover, salvar } from "./dados.js";
import AvisoGemini from "./AvisoGemini.jsx";
import AvisoGoogle from "./AvisoGoogle.jsx";

// janela de chave: o campo começa vazio e a chave guardada nunca volta do servidor
export { Janela };

export default function JanelaChave({ s, config, aoFechar, aoPronto }) {
  const tem = !!(s.chave && config[s.chave]);
  const [chave, setChave] = useState("");
  const [extras, setExtras] = useState(() => Object.fromEntries((s.extra || []).map(([k, , ph, ops]) => [k, ops ? config[k] || ph : config[k] || ""])));
  const [modelos, setModelos] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // serviço com aviso de cobrança (voz do Google): a chave só é salva depois do "entendi"
  const [aceito, setAceito] = useState(!s.aviso);

  // OpenCode e Antigravity: a lista vem da conta logada; sem lista fica o campo de texto
  useEffect(() => {
    if (!["opencode", "antigravity"].includes(s.id)) return;
    let vivo = true;
    lerModelos(s.id).then(r => { if (vivo && (r.modelos || []).length) setModelos(r.modelos); }).catch(() => {});
    return () => { vivo = false; };
  }, [s.id]);

  const enviar = async ev => {
    ev.preventDefault();
    const d = {}, k = chave.trim();
    if (s.chave && k) d[s.chave] = k;
    for (const [c, v] of Object.entries(extras)) d[c] = String(v).trim();
    if (s.chave && !k && !(s.extra || []).length) { setErro("Cole a chave antes de salvar."); return; }
    if (!aceito) { setErro("Marque que entendeu a cobrança antes de salvar."); return; }
    const cm = s.id + "_modelo";  // modelo que saiu do plano da conta: grava o padrão, como o aviso da janela diz
    if (modelos && cm in d && !modelos.includes(d[cm])) d[cm] = "";
    setOcupado(true); setErro("");
    // a chave só sai do campo depois de salvar: se o servidor recusar outro campo, não é preciso colar de novo
    try { await salvar(d); setChave(""); aoPronto(k ? "Chave guardada. Clique em Testar para conferir." : "Salvo."); }
    catch (e) { setErro("Não deu para salvar: " + (e.message || e)); setOcupado(false); }
  };

  // a confirmação é na própria janela (dois toques): a caixa do navegador trava a tela e não segue o visual
  const [confirmando, setConfirmando] = useState(false);
  const tirar = async () => {
    setOcupado(true); setErro("");
    try { await remover(s.chave); aoPronto("Chave removida."); }
    catch (e) { setErro("Não deu para remover: " + (e.message || e)); setOcupado(false); }
  };

  const pe = (
    <>
      <button type="submit" form="cx-form-chave" className="bt bt-principal bt-pequeno" disabled={ocupado}>Salvar</button>
      {s.chave && (confirmando ? (
        <>
          <span className="texto-p" role="alert">Remover a chave guardada do {s.nome}?</span>
          <button type="button" className="bt bt-pequeno" onClick={tirar} disabled={ocupado}><Trash2 className="ico ico-p" />Sim, remover</button>
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirmando(false)} disabled={ocupado}>Não</button>
        </>
      ) : (
        <button type="button" className="bt bt-pequeno" onClick={() => setConfirmando(true)} disabled={!tem || ocupado} title={tem ? undefined : "Nenhuma chave guardada"}><Trash2 className="ico ico-p" />Remover a chave</button>
      ))}
      {s.url && !s.aviso && <a className="bt bt-fantasma bt-pequeno" href={s.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="ico ico-p" />Obter chave</a>}
      <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoFechar}>Fechar</button>
    </>
  );

  return (
    <Janela titulo={s.nome} aoFechar={aoFechar} pe={pe}>
      <form id="cx-form-chave" className="cx-form" onSubmit={enviar}>
        {s.aviso === "google" && <AvisoGoogle />}
        {s.id === "gemini" && <AvisoGemini />}
        {s.aviso && (
          <label className="cx-aceite">
            <input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} />
            <span>Li o aviso: a cobrança é na minha conta do Google, por minha conta e risco.</span>
          </label>
        )}
        {s.chave && (
          <label className="cx-campo"><span>Chave de API</span>
            <input className="campo" type="password" autoComplete="off" spellCheck={false} value={chave} onChange={e => setChave(e.target.value)}
              placeholder={tem ? "guardada · cole outra para trocar" : "cole a sua chave aqui"} />
          </label>
        )}
        {(s.extra || []).map(([k, n, ph, ops]) => {
          const v = extras[k];
          const mudar = e => setExtras(x => ({ ...x, [k]: e.target.value }));
          const lista = modelos && k === s.id + "_modelo";
          return (
            <label key={k} className="cx-campo"><span>{n}</span>
              {ops ? (
                <select className="campo" value={v} onChange={mudar} data-fn="cx_openai_qualidade">{ops.map(o => <option key={o} value={o}>{o}</option>)}</select>
              ) : lista ? (
                <select className="campo" value={modelos.includes(v) ? v : ""} onChange={mudar}>
                  <option value="">Padrão do programa</option>
                  {modelos.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              ) : (
                <input className="campo" value={v} onChange={mudar} placeholder={`padrão: ${ph}`} spellCheck={false} />
              )}
              {lista && v && !modelos.includes(v) && <span className="texto-p">{v} não está mais no plano da sua conta: vale o padrão do programa.</span>}
            </label>
          );
        })}
        <p className="texto-p">Fica só no config.json deste PC (fora do git). {s.chave ? "Salvar não testa: use Testar depois." : ""}</p>
        {erro && <p className="cx-erro" role="alert">{erro}</p>}
      </form>
    </Janela>
  );
}


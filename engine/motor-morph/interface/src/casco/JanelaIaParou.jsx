// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { TriangleAlert as AlertTriangle } from "lucide-react";
import { api } from "../api.js";
import { hrefDe } from "../rota.js";
import { CER, PARA, PROGRAMAS, confirmar, corpoUmaIA } from "../telas/cerebro/dados.js";
import { ETAPA_NOME } from "../telas/projeto/comum.js";
import { retomar } from "../telas/projeto/dadosProducao.js";
import { useAvisar } from "./avisos.jsx";
import Janela from "./Janela.jsx";

// o tipo vem do servidor (projeto.falha_da_ia): cota, ausente (login, programa fechado, prazo) ou erro
const MOTIVO = {
  cota: "A cota de uso da IA acabou: ela não aceita mais pedidos até o limite voltar.",
  ausente: "A IA não respondeu: o login pode ter vencido, o programa pode estar fechado ou ela demorou demais.",
  erro: "A IA respondeu com erro várias vezes seguidas.",
};
// quem aparece no texto do erro já falhou agora: não é oferecido como troca
const NOME_EM = { claude: /claude|opus|sonnet|haiku|fable/i, codex: /codex/i, antigravity: /antigravity/i, opencode: /opencode|deepseek/i };

// a produção parou por causa da IA de texto: diz o que houve e deixa trocar a IA principal e continuar dali mesmo
export default function JanelaIaParou({ p, aoFechar }) {
  const avisar = useAvisar();
  const [progs, setProgs] = useState(null);
  const [fazendo, setFazendo] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/config").then(c => setProgs((c.inteligencia || {}).programas || {})).catch(() => setProgs({})); }, []);
  const falharam = PROGRAMAS.filter(k => NOME_EM[k].test(p.erro || ""));
  const instaladas = PROGRAMAS.filter(k => progs && progs[k] && (k === "claude" || PARA[k]));
  const outras = instaladas.filter(k => !falharam.includes(k));
  const reserva = k => k !== "claude" && progs && progs.claude ? " (o Claude fica de reserva)" : "";

  const seguir = async (k, nome) => {
    setFazendo(k || "mesma");
    let trocou = false;
    try {
      if (k) {
        // primeiro o teste: se a outra IA também não responder, nada muda na configuração
        setMsg(`Testando o ${nome} (gasta um pouquinho da cota dele)…`);
        const [r] = await confirmar([{ funcao: "escrita", modelo: k, nome }]);
        if (!r.ok) { setMsg(`${r.msg || `O ${nome} não respondeu.`} Nada mudou: escolha outra IA ou espere a cota voltar.`); return; }
        await api("/api/config", corpoUmaIA(k));
        trocou = true;
      }
      await retomar(p.nome);
      avisar(k ? `O ${nome} agora é a IA principal e a produção continuou de onde parou.` : "Produção retomada de onde parou.");
      aoFechar();
    } catch (e) {
      const m = e.message || String(e);
      setMsg(trocou ? `O ${nome} já ficou como IA principal, mas a produção não retomou: ${m}` : m);
    } finally { setFazendo(""); }
  };

  return (
    <Janela titulo="A produção parou por causa da IA" aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>
        <button type="button" className="bt" disabled={!!fazendo} onClick={() => seguir("")}
          title="Tenta de novo com a mesma IA (serve quando a cota já voltou ou o login foi refeito)">
          {fazendo === "mesma" ? "Retomando…" : "Tentar de novo com a mesma IA"}
        </button>
      </>
    }>
      <div className="ia-parou" data-fn="pr_janela_ia_parou">
        <p className="ia-parou-motivo"><AlertTriangle className="ico" aria-hidden="true" />{MOTIVO[p.erro_ia] || MOTIVO.erro}</p>
        <p className="texto-2">Parou em {ETAPA_NOME[p.falhou_em] || p.falhou_em || "uma etapa"}. O que já ficou pronto não se perde: ao continuar, o MOTOR MORPH refaz a etapa que parou e segue dali.</p>
        {p.erro && <p className="ia-parou-detalhe"><strong>O que a IA disse:</strong> {p.erro}</p>}
        <h3 className="ia-parou-titulo">Usar outra IA como principal</h3>
        <p className="texto-2">Ela passa a ser a principal de tudo o que faz, no lugar do que estava escolhido em cada função. Dá para ajustar depois em “Escolher a IA de cada função”.</p>
        {progs === null ? <p className="texto-2">Procurando as IAs deste computador…</p>
          : outras.length ? (
            <div className="ia-parou-ias">
              {outras.map(k => (
                <button key={k} type="button" className="bt bt-principal ia-parou-bt" disabled={!!fazendo} onClick={() => seguir(k, CER[k][0])}
                  title={`Testa o ${CER[k][0]}; se ele responder, vira a IA principal${reserva(k)} e a produção continua`}>
                  {fazendo === k ? `Ligando o ${CER[k][0]}…` : `Usar o ${CER[k][0]} e continuar`}
                </button>
              ))}
            </div>
          ) : <p className="texto-2">{instaladas.length
            ? "As outras IAs deste computador também falharam agora (veja acima o que cada uma disse). Espere a cota voltar ou conecte outra IA."
            : "Nenhuma outra IA de texto está instalada neste computador. Instale e conecte outra, ou espere a cota voltar."}</p>}
        {msg && <p className="ia-parou-msg" role="status">{msg}</p>}
        <p className="texto-2">
          <a href={hrefDe("/cerebro")}>Conectar outra IA</a> · <a href={hrefDe("/inteligencia")}>Escolher a IA de cada função</a>
        </p>
      </div>
    </Janela>
  );
}

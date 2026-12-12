// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { DatabaseBackup } from "lucide-react";
import { api } from "../../api.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { enviarAnexo, lerAnexos } from "./dados.js";
import { contar } from "./acoes.js";

const frase = r => [
  contar(r.trazidos.length, "canal trazido", "canais trazidos") + (r.trazidos.length ? ": " + r.trazidos.join(", ") : "") + ".",
  r.ja_tinha.length ? contar(r.ja_tinha.length, "já estava aqui e ficou como estava", "já estavam aqui e ficaram como estavam") + "." : "",
  r.anexos ? contar(r.anexos, "anexo copiado", "anexos copiados") + "." : "",
  r.falhas.length ? `Não vieram ${contar(r.falhas.length, "anexo", "anexos")}: ${r.falhas.slice(0, 3).join("; ")}.` : "",
].filter(Boolean).join(" ");

// Traz para a pasta do MOTOR MORPH o que o Oráculo antigo guardou no navegador (canais, notas, anexos e logins).
// O programa antigo mora noutro endereço (porta 4173) e o navegador não deixa uma página ler os dados da outra: por isso
// uma aba dele (oraculo/web/levar.html) é aberta só para entregar os dados a esta tela, e fecha em seguida.
// Nada é apagado lá e nada que já veio é sobrescrito aqui (o servidor recusa), então dá para repetir sem medo.
export default function Trazer({ aoTrazido }) {
  const avisar = useAvisar();
  const [fase, setFase] = useState("");
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState("");
  const desligar = useRef(null);
  useEffect(() => () => { if (desligar.current) desligar.current(); }, []);

  const gravar = async ({ canais = [], cofres = [], anexos = [] }) => {
    const r = { trazidos: [], ja_tinha: [], anexos: 0, falhas: [] };
    for (const c of canais) {  // um canal por pedido: um canal com muitas notas não estoura o tamanho do pedido
      const p = await api("/api/oraculo/trazer", { canais: [c], cofres: cofres.filter(k => k.id === c.id) });
      r.trazidos.push(...p.trazidos);
      r.ja_tinha.push(...p.ja_tinha);
    }
    // anexos: só os que ainda não estão aqui (repetir depois de uma falha completa o que faltou)
    for (const c of canais) {
      const doCanal = anexos.filter(a => a.channelId === c.id && a.blob);
      if (!doCanal.length) continue;
      const aqui = new Set((await lerAnexos(c.id)).map(a => a.id));
      for (const a of doCanal) {
        if (aqui.has(a.id)) continue;
        try {
          await enviarAnexo({ id: a.id, channelId: a.channelId, path: a.path, name: a.name, mime: a.mime, createdAt: a.createdAt }, a.blob);
          r.anexos += 1;
        } catch (e) {
          r.falhas.push(`${a.name}: ${e.message || e}`);
        }
        setResumo({ ...r });
      }
    }
    return r;
  };

  const trazer = async () => {
    setErro("");
    setResumo(null);
    if (window.pywebview) {  // a janela própria do MOTOR MORPH não tem abas, e esta troca conversa com a aba do Oráculo antigo
      setErro("Trazer do Oráculo antigo só funciona no navegador. Abra " + location.origin + " no Edge ou no Chrome e clique de novo.");
      return;
    }
    setFase("abrindo");
    // a aba abre antes do pedido: aberta depois da espera, o navegador a barraria como janela não pedida
    const aba = window.open("about:blank", "_blank");
    if (!aba) {
      setFase("");
      setErro("O navegador não deixou abrir a aba do Oráculo antigo. Permita janelas para esta página e tente de novo.");
      return;
    }
    let origem;
    try {
      const r = await api("/api/oraculo/abrir", {});
      origem = new URL(r.url).origin;
      aba.location.href = r.url + "levar.html";
    } catch (e) {
      aba.close();
      setFase("");
      setErro(e.message || String(e));
      return;
    }
    const parar = () => { clearTimeout(prazo); window.removeEventListener("message", ouvir); desligar.current = null; };
    const falhar = texto => { parar(); setFase(""); setErro(texto); };
    const prazo = setTimeout(() => falhar("O Oráculo antigo não respondeu. Feche a aba dele e tente de novo."), 60000);
    const ouvir = async ev => {
      // só vale mensagem da aba que esta tela abriu, vinda do endereço do Oráculo antigo
      if (ev.origin !== origem || ev.source !== aba || !ev.data) return;
      if (ev.data.tipo === "oraculo:pronto") { setFase("lendo"); aba.postMessage({ tipo: "oraculo:levar" }, origem); return; }
      if (ev.data.tipo === "oraculo:erro") { falhar("O Oráculo antigo não conseguiu ler os dados: " + ev.data.erro); return; }
      if (ev.data.tipo !== "oraculo:dados") return;
      parar();
      try { aba.close(); } catch { /* a pessoa já fechou */ }
      setFase("gravando");
      try {
        const r = await gravar(ev.data);
        setResumo(r);
        setFase("feito");
        // a tela troca do vazio para a carteira e este cartão renasce fechado: o resultado também vai no aviso, que fica
        avisar("Pronto. " + frase(r), r.falhas.length ? "erro" : undefined);
        if (aoTrazido) aoTrazido();
      } catch (e) {
        setFase("");
        setErro("Parou no meio: " + (e.message || e) + " Pode clicar de novo: o que já veio não é repetido.");
        if (aoTrazido) aoTrazido();
      }
    };
    desligar.current = parar;
    window.addEventListener("message", ouvir);
  };

  const ocupado = ["abrindo", "lendo", "gravando"].includes(fase);
  const andamento = { abrindo: "Abrindo o Oráculo antigo…", lendo: "Lendo o que está guardado no navegador…", gravando: "Gravando na pasta do MOTOR MORPH…" }[fase];
  return (
    <section className="cartao compacto" aria-label="Trazer os dados do Oráculo antigo">
      <div className="cartao-cab">
        <span className="rotulo">Oráculo antigo</span>
      </div>
      <p className="texto-p">
        Os canais, as notas, os prints e os logins que você guardou no Oráculo antigo ficaram no navegador. Este botão copia tudo
        para a pasta do MOTOR MORPH. Nada é apagado lá e o que já veio não é sobrescrito. Use o mesmo navegador em que você usava o Oráculo.
      </p>
      <p>
        <button type="button" className="bt" onClick={trazer} disabled={ocupado} data-fn="oraculo_trazer_dados">
          <DatabaseBackup className="ico ico-p" />{ocupado ? andamento : "Trazer os dados do Oráculo antigo"}
        </button>
      </p>
      {erro && <p className="texto-p" role="alert">{erro}</p>}
      <p className="texto-p" data-fn="oraculo_janela_propria">O Oráculo antigo continua abrindo sozinho, em janela própria, pelo atalho ABRIR_ORACULO.bat da pasta do MOTOR MORPH.</p>
      {resumo && (
        <p className="texto-p" role="status">
          {fase === "feito" ? "Pronto. " : ""}{frase(resumo)}
        </p>
      )}
    </section>
  );
}

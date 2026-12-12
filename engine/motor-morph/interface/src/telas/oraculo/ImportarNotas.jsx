// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { FolderOpen, ImagePlus, Import } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { enviarAnexo, TETO_ANEXO } from "./dados.js";
import { prepareScreenshots, prepareVault } from "./nucleo.js";
import { erroDe } from "./acoes.js";

const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

// prints e vault: cada anexo vai ao servidor primeiro e só depois o canal grava as pastas e notas novas
export default function ImportarNotas({ ultimo, anexos, gravar, recarregar, aoTerminar }) {
  const avisar = useAvisar();
  const prints = useRef(null);
  const pasta = useRef(null);
  const [explica, setExplica] = useState(false);
  const [andamento, setAndamento] = useState(null);
  const [sobra, setSobra] = useState("");
  const ocupado = Boolean(andamento);

  const levar = async (lote, vault) => {
    const cabem = lote.assets.filter(a => a.bytes <= TETO_ANEXO);
    const grandes = lote.assets.filter(a => a.bytes > TETO_ANEXO).map(a => a.name);
    const falhas = [];
    let enviados = 0;
    try {
      for (const [i, a] of cabem.entries()) {
        setAndamento({ feitos: i, total: cabem.length });
        const { blob, ...meta } = a;
        try { await enviarAnexo(meta, blob); enviados += 1; } catch (e) { falhas.push(`${a.name} (${erroDe(e)})`); }
      }
      setAndamento({ feitos: cabem.length, total: cabem.length });
      const c = ultimo();
      if (lote.notes.length || lote.folders.some(p => !c.folders.includes(p))) {
        await gravar(atual => {
          const usados = new Set(atual.notes.map(n => n.path.normalize().toLowerCase()));
          if (lote.notes.some(n => usados.has(n.path.normalize().toLowerCase()))) throw new Error("Uma nota com o mesmo nome foi criada durante a importação. Importe de novo.");
          return { ...atual, folders: [...new Set([...atual.folders, ...lote.folders])], notes: [...atual.notes, ...lote.notes] };
        });
      }
      const feito = vault
        ? `${plural(lote.notes.length, "nota", "notas")} e ${plural(enviados, "anexo", "anexos")} importados.`
        : `${plural(enviados, "print adicionado", "prints adicionados")}.`;
      avisar(feito + (lote.skipped ? ` ${plural(lote.skipped, "arquivo oculto ficou", "arquivos ocultos ficaram")} de fora.` : ""));
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
    } finally {
      setSobra([
        grandes.length ? `Não couberam (mais de 15 MB): ${grandes.join(", ")}.` : "",
        falhas.length ? `Não deu para enviar: ${falhas.join("; ")}.` : "",
      ].filter(Boolean).join(" "));
      setAndamento(null);
      aoTerminar(lote.folders[0]);
    }
  };

  const escolheuPrints = async ev => {
    const arquivos = Array.from(ev.target.files || []);
    ev.target.value = "";
    if (!arquivos.length || ocupado) return;
    setSobra("");
    let lote;
    try { lote = { folders: ["Prints"], notes: [], assets: prepareScreenshots(arquivos, ultimo(), anexos), skipped: 0 }; }
    catch (e) { avisar(erroDe(e), "erro"); return; }
    await levar(lote, false);
  };

  const escolheuPasta = async ev => {
    const arquivos = Array.from(ev.target.files || []);
    ev.target.value = "";
    if (!arquivos.length || ocupado) return;
    setSobra("");
    setAndamento({ lendo: true });
    let lote;
    try { lote = await prepareVault(arquivos, ultimo(), anexos); }
    catch (e) { setAndamento(null); avisar(erroDe(e), "erro"); return; }
    await levar(lote, true);
  };

  const pct = andamento && andamento.total ? Math.round((andamento.feitos / andamento.total) * 100) : 0;
  return (
    <div className="on-importar">
      <button type="button" className="bt bt-pequeno" data-fn="oraculo_prints" disabled={ocupado} title="Adicionar imagens à pasta Prints"
        onClick={() => prints.current && prints.current.click()}>
        <ImagePlus className="ico ico-p" aria-hidden="true" />Adicionar prints
      </button>
      <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_importar_vault" disabled={ocupado}
        title="Copiar uma pasta de notas em Markdown para o canal" onClick={() => setExplica(true)}>
        <Import className="ico ico-p" aria-hidden="true" />Importar vault
      </button>
      <input ref={prints} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp" multiple hidden
        aria-label="Escolher os prints" onChange={escolheuPrints} />
      <input ref={pasta} type="file" webkitdirectory="" multiple hidden aria-label="Escolher a pasta do vault" onChange={escolheuPasta} />
      {andamento && (
        <div className="on-andamento" role="status">
          <span className="texto-p">{andamento.lendo ? "Lendo a pasta…" : `Enviando anexos: ${andamento.feitos} de ${andamento.total}`}</span>
          {!andamento.lendo && <span className="progresso"><span style={{ "--p": pct + "%" }} /></span>}
        </div>
      )}
      {sobra && <p className="texto-p on-sobra" role="alert">{sobra}</p>}
      {explica && (
        <Janela titulo="Importar vault" aoFechar={() => setExplica(false)}
          pe={<>
            <button type="button" className="bt bt-fantasma" onClick={() => setExplica(false)}>Cancelar</button>
            <button type="button" className="bt bt-principal" onClick={() => { setExplica(false); if (pasta.current) pasta.current.click(); }}>
              <FolderOpen className="ico ico-p" aria-hidden="true" />Selecionar pasta
            </button>
          </>}>
          <div className="on-prosa">
            <p>Selecione a pasta raiz do seu vault (a pasta das suas notas em Markdown). O Oráculo copia as notas e os anexos para este canal e mantém a estrutura de pastas.</p>
            <p>As pastas ocultas (as que começam com ponto) ficam de fora. Anexo com mais de 15 MB não cabe e fica de fora.</p>
            <p>Os arquivos copiados ficam na pasta do MOTOR MORPH e podem ter dados sensíveis. Para senhas, use os Logins do canal.</p>
          </div>
        </Janela>
      )}
    </div>
  );
}

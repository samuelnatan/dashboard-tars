// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion } from "motion/react";
import { Check, Clock, Copy, Download, FileText, FolderOpen, Image as Imagem, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { Breve, useEntrada } from "./comuns.jsx";
import { abrirPasta, baixar, copiar, importarTemp, listaPrompts } from "./dados.js";

const n2 = n => String(n).padStart(2, "0");

export function NavPedidos({ ps, p, aoEscolher, aoLer, avisar }) {
  const entrada = useEntrada();
  const [ocupado, setOcupado] = useState("");
  const pedidos = p ? p.pedidos || [] : [];
  const chegaram = pedidos.filter(x => x.chegou && !x.na_cena);
  const motivo = !p ? "" : !chegaram.length ? "Nenhuma imagem chegou ainda."
    : !p.midia_pronta ? "Importa depois da etapa Mídia deste vídeo (a cena precisa existir na linha do tempo). As imagens esperam na pasta temporária." : "";
  const rodar = async (qual, fn) => {
    setOcupado(qual);
    try { await fn(); } catch (x) { avisar(x.message || String(x), "erro"); } finally { setOcupado(""); }
  };
  const importar = () => rodar("importar", async () => {
    const r = await importarTemp(p.nome);
    const erros = r.erros || [];
    avisar(`${(r.importados || []).length} imagem(ns) nas cenas${erros.length ? ` · ${erros.length} com erro: ${erros[0]}` : ""}.`, erros.length ? "erro" : "");
    await aoLer();
  });
  const exportar = f => {
    if (!p || !pedidos.length) return avisar("Este vídeo não tem pedidos de imagem.", "erro");
    baixar(listaPrompts(p, f));
    avisar(`Lista com ${pedidos.length} prompt(s) baixada. Salve cada resultado com o nome da linha (motor_morph__…__cena_NN) e ele volta sozinho para a cena.`);
  };
  const copiarT = t => copiar(t).then(() => avisar("Copiado."), x => avisar(x.message || String(x), "erro"));

  return (
    <>
      {p && (
        <section className="cartao" aria-label="Imagens esperando o seu aceite">
          <div className="cartao-cab fl-quebra">
            <div className="fl-cab-titulo">
              <h2 className="titulo-secao">Esperando o seu aceite</h2>
              <span className={"fl-conta" + (chegaram.length ? " ambar" : "")} aria-live="polite">{chegaram.length}</span>
            </div>
            <div className="fl-cab-fim">
              <span className="texto-p">Importe para usar no vídeo</span>
              <button type="button" className="bt bt-principal bt-pequeno" onClick={importar} disabled={!!motivo || !!ocupado} title={motivo || undefined} data-fn="fi_pedidos">
                <Check className="ico ico-p" />{ocupado === "importar" ? "Importando…" : `Importar o que chegou (${chegaram.length})`}
              </button>
            </div>
          </div>
          {motivo && <p className="texto-p" role="status">{motivo}</p>}
          {chegaram.length > 0 && (
            <>
              <div className="fl-grade-img">
                {chegaram.map((x, i) => (
                  <motion.article key={x.arquivo || x.n} className="fl-img" {...entrada(i)}>
                    <div className="mini-169"><span className="mini-rotulo">Cena {n2(x.n)}</span></div>
                    <div className="fl-img-texto">
                      <span className="linha-titulo" title={p.titulo}>{p.titulo}</span>
                      <span className="texto-p">Chegou · falta importar</span>
                    </div>
                    <div className="fl-img-acoes">
                      <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Aceitar uma a uma ainda não existe: use Importar o que chegou"><Check className="ico ico-p" />Aceitar</button>
                      <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true" title="Recusar uma a uma ainda não existe"><X className="ico ico-p" />Recusar</button>
                    </div>
                  </motion.article>
                ))}
              </div>
              <p className="texto-p fila">Aceitar ou recusar uma imagem por vez: <Breve /></p>
            </>
          )}
        </section>
      )}

      <section className="cartao" aria-label="Pedidos ao navegador" data-fn="fi_pedidos">
        <div className="cartao-cab fl-quebra">
          <div className="fl-cab-titulo fl-min">
            <h2 className="titulo-secao reticencias">Pedidos{p ? " deste vídeo · " + p.titulo : ""}</h2>
            <span className="fl-conta">{pedidos.length}</span>
          </div>
          <div className="fl-cab-fim">
            {p && <button type="button" className="bt bt-pequeno" onClick={() => exportar("csv")} title="Para usar em outra ferramenta: nome do arquivo, cena e prompt" data-fn="fi_prompts_arquivo"><FileText className="ico ico-p" />Prompts em .csv</button>}
            {p && <button type="button" className="bt bt-pequeno" onClick={() => exportar("txt")} title="Um prompt por linha, com o nome da cena" data-fn="fi_prompts_arquivo"><Download className="ico ico-p" />Prompts em .txt</button>}
            <button type="button" className="bt bt-pequeno" onClick={() => rodar("downloads", () => abrirPasta("downloads"))} disabled={ocupado === "downloads"} data-fn="fi_downloads">
              <FolderOpen className="ico ico-p" />Abrir a pasta Downloads
            </button>
          </div>
        </div>
        {ps.length > 1 && (
          <label className="fl-escolha">
            <span className="rotulo">Vídeo</span>
            <select className="campo" value={p ? p.nome : ""} onChange={ev => aoEscolher(ev.target.value)}>
              {ps.map(x => <option key={x.nome} value={x.nome}>{x.titulo}</option>)}
            </select>
          </label>
        )}
        {pedidos.length ? (
          <ul className="linhas">
            {pedidos.map((x, i) => (
              <motion.li key={x.arquivo || x.n} className="linha" {...entrada(i)}>
                <span className={"fl-pend-ico" + (x.na_cena ? " verde" : x.chegou ? " ambar" : "")}><Imagem className="ico" /></span>
                <div className="linha-texto">
                  <p className="linha-titulo" title={x.fala || ""}>Cena {n2(x.n)} · {x.fala ? x.fala.slice(0, 80) : "cena " + x.n}</p>
                  <p className="fl-pedido-prompt" title={x.prompt}>{String(x.prompt || "").slice(0, 110)}</p>
                </div>
                <div className="linha-fim">
                  {x.na_cena ? <span className="selo selo-ok"><Check className="ico ico-p" />na cena</span>
                    : x.chegou ? <span className="selo selo-turbo">chegou · falta importar</span>
                    : <span className="selo">esperando</span>}
                  <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => copiarT(x.prompt)} data-fn="fi_pedidos"><Copy className="ico ico-p" /><span>Copiar o prompt</span></button>
                  <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => copiarT(x.arquivo)} title="Salve o arquivo baixado com este nome" data-fn="fi_pedidos"><Copy className="ico ico-p" /><span>Copiar o nome</span></button>
                </div>
              </motion.li>
            ))}
          </ul>
        ) : (
          <div className="vazio">
            <span className="vazio-ico"><Imagem className="ico" /></span>
            <h3>Nenhum pedido.</h3>
            <p>Eles aparecem quando a direção de um vídeo tem cenas de imagem gerada.</p>
          </div>
        )}
        {p && <p className="texto-p fl-nota">Sem a extensão: copie o prompt, gere no site e baixe salvando com o nome copiado. O MOTOR MORPH pega sozinho na pasta Downloads. O que não chegar continua "esperando", nunca um sucesso fingido.</p>}
      </section>
    </>
  );
}

export function Lote() {
  return (
    <section className="cartao" aria-label="Modo lote">
      <div className="cartao-cab fl-quebra">
        <div className="fl-cab-titulo"><h2 className="titulo-secao">Modo lote</h2><Breve /></div>
        <span className="texto-p reticencias">Vai enviar os prompts um depois do outro, sozinho</span>
      </div>
      <div className="pilha">
        <p className="fl-texto">Os sites podem não gostar de muitos pedidos seguidos e pedir verificação ou travar a sua conta. Hoje a extensão manda um pedido por vez, com uma espera sorteada entre os dois tempos que você escolhe nela.</p>
        <div className="fl-lote">
          <a className="bt bt-pequeno" href={hrefDe("/conexoes")} data-fn="cx_intervalo_flow"><Clock className="ico ico-p" />Intervalo entre prompts: mudar em Conexões</a>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="O lote que envia sozinho ainda não existe" data-fn="ext_pro_lote">
            Ligar o modo lote <Breve />
          </button>
        </div>
      </div>
    </section>
  );
}

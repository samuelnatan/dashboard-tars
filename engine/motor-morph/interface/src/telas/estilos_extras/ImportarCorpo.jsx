// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { CircleDashed, CircleCheck, Package, Upload, Wrench, Zap } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { CONFERE, cascata } from "./dados.js";
import { enviarEstilo } from "./importacao.js";

// Trazer estilo novo: manda o .zip (ou o caminho de uma pasta) para o servidor, mostra a conferência e só instala com o botão
export default function ImportarCorpo() {
  const reduzir = useReducedMotionConfig();
  const entrada = useRef(null);
  const [origem, setOrigem] = useState(null); // { arquivo } ou { pasta }
  const [pasta, setPasta] = useState("");
  const [conf, setConf] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [instalado, setInstalado] = useState(false);

  const rodar = async (o, instalar) => {
    setOcupado(true);
    setErro("");
    try {
      const r = await enviarEstilo({ ...o, instalar });
      setOrigem(o);
      setConf(r);
      setInstalado(instalar);
    } catch (e) {
      setConf(null);
      setOrigem(null);
      setInstalado(false);
      setErro(e.message);
    } finally {
      setOcupado(false);
    }
  };
  const escolher = arquivo => {
    if (!arquivo) return;
    if (!/\.zip$/i.test(arquivo.name)) { setConf(null); setErro("Escolha um arquivo .zip."); return; }
    rodar({ arquivo }, false);
  };
  const nomeOrigem = origem ? (origem.arquivo ? origem.arquivo.name : origem.pasta) : "";

  return (
    <div className="ek-corpo">
      <section className="cartao" aria-label="Trazer estilo novo">
        <div className="ek-assist-cab">
          <div>
            <h2 className="titulo-secao">Trazer estilo novo</h2>
            <p className="texto-p">Traga a pasta de um estilo (em .zip ou pelo caminho dela). O MOTOR MORPH confere os arquivos e os endereços antes de instalar, mas não lê o script das cenas: instale só de quem você confia. Nunca troca um estilo que já existe.</p>
          </div>
        </div>

        <div className="ek-soltar" data-fn="es_estilo_novo_soltando_a_pasta"
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); escolher(e.dataTransfer.files[0]); }}>
          <span className="ek-nova-ico"><Upload className="ico" /></span>
          <strong>Solte aqui o pacote do estilo</strong>
          <span className="texto-p">Só arquivos .zip · ou</span>
          <input ref={entrada} type="file" accept=".zip" hidden onChange={e => { escolher(e.target.files[0]); e.target.value = ""; }} />
          <button type="button" className="bt bt-pequeno" disabled={ocupado} onClick={() => entrada.current.click()} data-fn="es_estilo_novo_soltando_a_pasta">
            Escolher o pacote
          </button>
          <span className="texto-p">ou o caminho de uma pasta deste computador</span>
          <div className="fila">
            <input className="campo" aria-label="Caminho da pasta do estilo" placeholder="C:\estilos\meu-estilo" value={pasta} onChange={e => setPasta(e.target.value)} />
            <button type="button" className="bt bt-pequeno" disabled={ocupado || !pasta.trim()} onClick={() => rodar({ pasta: pasta.trim() }, false)}>
              Conferir a pasta
            </button>
          </div>
        </div>

        <div className="ek-pacote" role="status">
          {conf ? <CircleCheck className="ico" /> : <Package className="ico" />}
          <span className="ek-pacote-txt">
            <b>{ocupado ? "Conferindo o pacote…" : instalado ? `${conf.nome} instalado` : conf ? `${conf.nome} passou na conferência` : "Nenhum pacote escolhido"}</b>
            <span className="texto-p">{conf ? nomeOrigem : "A conferência aparece aqui depois que você escolher o pacote."}</span>
          </span>
        </div>
        {erro && <p className="dica-erro" role="alert">{erro}</p>}

        <p className="rotulo ek-rotulo">Conferência</p>
        <ul className="ek-confere">
          {CONFERE.map((c, i) => (
            <motion.li key={c.chave} className={c.largo ? "ek-largo" : undefined} {...cascata(i, reduzir)}>
              {conf ? <CircleCheck className="ico" aria-hidden="true" /> : <CircleDashed className="ico" aria-hidden="true" />}
              <span className="ek-chave">{c.chave}</span>
              <strong>{conf ? c.ler(conf) : "aguardando o pacote"}</strong>
            </motion.li>
          ))}
          <li className="ek-largo ek-atencao">
            <Wrench className="ico" aria-hidden="true" />
            <span className="ek-cresce">Se faltar algo no pacote (por exemplo, cores da paleta), o MOTOR MORPH vai poder consertar.</span>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
              Consertar<span className="selo selo-breve">em breve</span>
            </button>
          </li>
        </ul>

        <div className="ek-assist-pe">
          <p className="texto-p">Instale só de quem você confia: as cenas rodam no navegador interno. Vai aparecer na tela Estilos.</p>
          <div className="fila">
            <a href={hrefDe("/estilos")} className="bt bt-fantasma">Cancelar</a>
            <button type="button" className="bt bt-principal" disabled={!conf || ocupado || instalado} onClick={() => rodar(origem, true)} data-fn="es_estilo_novo_soltando_a_pasta">
              {instalado ? "Estilo instalado" : "Instalar o estilo"}
            </button>
          </div>
        </div>
      </section>

      <aside className="cartao ek-previa" aria-label="Prévia do estilo importado">
        <div className="cartao-cab">
          <h2 className="titulo-secao">Prévia</h2>
          <span className="selo">Depois de instalar</span>
        </div>
        <div className="ek-previa-par">
          <figure>
            <span className="mini-169 tom-noite"><span className="mini-rotulo">Gravada depois, pela ficha</span></span>
            <figcaption>Vídeo longo</figcaption>
          </figure>
          <figure>
            <span className="mini-916 tom-roxo" />
            <figcaption>Shorts</figcaption>
          </figure>
        </div>
        <button type="button" className="bt ek-previa-bt" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
          <Zap className="ico" />Gerar teste com a minha cena<span className="selo selo-breve">em breve</span>
        </button>
        <p className="texto-p ek-centro">A prévia usa a sua placa de vídeo: grave pelo botão da ficha do estilo, em Estilos.</p>
      </aside>
    </div>
  );
}

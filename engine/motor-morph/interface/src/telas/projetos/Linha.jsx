// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Archive, ArchiveRestore, CircleCheck, Clock, Copy, Ellipsis, Eraser, FileText, Folder, FolderOpen, Pencil, Smartphone, Trash2, TriangleAlert, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { DoisToques } from "../fila/comuns.jsx";
import { PERGUNTA } from "./EmProducao.jsx";
import Menu from "./Menu.jsx";
import { duracao, ehShort, estadoDe, etapa, fora, inicio, quando, tomDe } from "./dados.js";

const ICONE = { espera: Clock, pronto: CircleCheck, parou: TriangleAlert };

function Breve({ icone: Icone, texto, sub }) {
  return (
    <button type="button" role="menuitem" className="em-breve" disabled aria-disabled="true">
      <Icone className="ico" /><span className="mi"><span>{texto}</span>{sub && <small>{sub}</small>}</span>
      <span className="selo selo-breve">em breve</span>
    </button>
  );
}

export default function Linha({ p, i, pasta, acoes }) {
  const [aberto, setAberto] = useState(false);
  const bt = useRef(null);
  const rodando = p.estado === "rodando";
  const e = estadoDe(p);
  const Icone = ICONE[e.classe];
  const q = quando(p.atualizado);
  const curto = ehShort(p);
  const dur = duracao(p);
  const titulo = p.titulo || p.nome;
  const fechar = volta => { setAberto(false); if (volta && bt.current) bt.current.focus(); };
  const ocupado = rodando ? "Produzindo agora" : undefined;

  return (
    <li className={"linha pj-entra" + (aberto ? " menu-aberto" : "")} style={{ animationDelay: `${Math.min(i, 12) * 0.04}s` }}
      draggable={!rodando} title={rodando ? undefined : "Arraste até uma pasta para pôr o vídeo nela"}
      onDragStart={ev => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/motor_morph-projeto", p.nome); }}>
      <span className={(curto ? "mini-916 " : "mini-169 ") + tomDe(p.nome)} aria-hidden="true">
        {dur && !curto && <span className="mini-duracao">{dur}</span>}
      </span>
      <div className="pj-meio">
        <div className="linha-texto">
          <a className="linha-titulo" href={hrefDe(inicio(p))} draggable={false} title={titulo}>{titulo}</a>
          <span className="linha-meta">
            {curto ? <span className="formato">Short 9:16</span> : "Vídeo longo 16:9"}
            {pasta && <><span className="sep">·</span>{pasta}</>}
          </span>
        </div>
        {rodando && (  /* pedido de 11/12: depois de começar, só dava para parar na Fila */
          <span className="pj-cancelar" data-fn="pj_cancelar_na_lista">
            <DoisToques rotulo="Cancelar" sim="Sim, cancelar" className="bt fl-bt-cancelar" icone={<X className="ico ico-p" />}
              titulo={PERGUNTA} aoConfirmar={() => acoes.cancelar(p)} />
          </span>
        )}
      </div>
      <div className={"estado " + e.classe}>
        <span className="estado-linha">
          {Icone && <Icone className="ico ico-p" />}
          <span className="reticencias"><b>{e.titulo}</b>{e.resto ? ` · ${e.resto}` : ""}</span>
        </span>
        {e.progresso != null && (
          <span className="progresso" role="progressbar" aria-label={`Andamento de ${titulo}`} aria-valuenow={e.progresso} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ "--p": e.progresso + "%" }} />
          </span>
        )}
        {p.estado === "falhou" && (
          <>
            <span className="estado-extra" title={p.erro || ""}>{p.erro || "sem detalhe do erro"}</span>
            <span className="estado-extra links"><a href={hrefDe("/fila")}>Retomar ou ver o log na Fila</a></span>
          </>
        )}
        {p.pendente_em && p.estado !== "falhou" && (
          <span className="estado-extra links" title={p.pendente_erro || ""}>
            <span>{p.pendente_titulo || `${etapa(p.pendente_em)} não saiu`}</span><a href={hrefDe("/fila")}>Ver na Fila</a>
          </span>
        )}
        {p.fechado && <span className="estado-extra">Só a exportação completa ficou neste projeto</span>}
      </div>
      <time className="data" dateTime={q.iso || undefined}>{q.texto}</time>
      <div className="acoes">
        <button ref={bt} type="button" className="bt bt-fantasma bt-icone bt-pequeno bt-mais" aria-haspopup="menu" aria-expanded={aberto}
          aria-label={`Mais ações de ${titulo}`} title="Mais ações" onClick={() => setAberto(a => !a)}>
          <Ellipsis className="ico" />
        </button>
        {aberto && (
          <Menu rotulo={`Ações de ${titulo}`} aoFechar={fechar}>
            <button type="button" role="menuitem" onClick={() => acoes.renomear(p)}>
              <Pencil className="ico" /><span className="mi"><span>Renomear</span></span>
            </button>
            <button type="button" role="menuitem" onClick={() => acoes.mover(p)} disabled={rodando} title={ocupado} data-fn="barra_por_na_pasta">
              <Folder className="ico" /><span className="mi"><span>Pôr numa pasta</span><small>{rodando ? "produzindo agora" : "ou arraste o vídeo até a pasta"}</small></span>
            </button>
            <button type="button" role="menuitem" onClick={() => acoes.duplicar(p)} disabled={acoes.ocupado} data-fn="aj_duplicar_projeto">
              <Copy className="ico" /><span className="mi"><span>Duplicar configurações</span><small>mesmas escolhas, sem copiar arquivos</small></span>
            </button>
            <button type="button" role="menuitem" onClick={() => acoes.resumo(p)}>
              <FileText className="ico" /><span className="mi"><span>Resumo do projeto</span><small>entregas, decisões e versões</small></span>
            </button>
            <Breve icone={FolderOpen} texto="Abrir a pasta" sub="no Windows" />
            {!fora("shorts") && <Breve icone={Smartphone} texto="Fazer Shorts deste vídeo" sub="abre o Estúdio de Shorts" />}
            <button type="button" role="menuitem" onClick={() => acoes.arquivar(p)} disabled={acoes.ocupado} data-fn="aj_arquivar_projeto">
              {p.arquivado ? <ArchiveRestore className="ico" /> : <Archive className="ico" />}
              <span className="mi"><span>{p.arquivado ? "Desarquivar" : "Arquivar"}</span><small>{p.arquivado ? "volta para a lista de vídeos" : "sai da lista sem apagar nada"}</small></span>
            </button>
            <hr />
            <button type="button" role="menuitem" onClick={() => acoes.limpar(p)} disabled={rodando} title={ocupado}>
              <Eraser className="ico" /><span className="mi"><span>Limpar render</span><small>apaga de vez o render e a montagem; o vídeo final fica</small></span>
            </button>
            <button type="button" role="menuitem" className="perigo" onClick={() => acoes.excluir(p)} disabled={rodando}
              title={rodando ? "Produzindo agora: pare na Fila antes" : undefined} data-fn="barra_excluir_video">
              <Trash2 className="ico" /><span className="mi"><span>Excluir o vídeo</span><small>vai para a Lixeira</small></span>
            </button>
            {p.video && !p.fechado && (
              <>
                <hr />
                <button type="button" role="menuitem" className="ok" onClick={() => acoes.fechar(p)} disabled={rodando} title={ocupado}>
                  <CircleCheck className="ico" /><span className="mi"><span>Aprovado, fechar</span><small>fica só a exportação completa; o resto é apagado</small></span>
                </button>
              </>
            )}
          </Menu>
        )}
      </div>
    </li>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Ellipsis, Folder, FolderOpen, Pencil, Trash2 } from "lucide-react";
import Menu from "./Menu.jsx";

export default function Pasta({ nome, n, i, ativa, aoAbrir, aoRenomear, aoApagar, aoSoltar }) {
  const [aberto, setAberto] = useState(false);
  const [alvo, setAlvo] = useState(false);
  const bt = useRef(null);
  const fechar = volta => { setAberto(false); if (volta && bt.current) bt.current.focus(); };
  const classe = "pasta pj-entra" + (n ? "" : " vazia") + (alvo ? " alvo" : "") + (ativa ? " ativa" : "") + (aberto ? " menu-aberto" : "");

  return (
    <div className={classe} style={{ animationDelay: `${Math.min(i, 12) * 0.04}s` }}
      onDragOver={ev => { if (ev.dataTransfer.types.includes("text/motor_morph-projeto")) { ev.preventDefault(); setAlvo(true); } }}
      onDragLeave={() => setAlvo(false)}
      onDrop={ev => { ev.preventDefault(); setAlvo(false); const id = ev.dataTransfer.getData("text/motor_morph-projeto"); if (id) aoSoltar(id, nome); }}>
      <Folder className="ico" />
      <button type="button" className="pasta-texto" aria-pressed={ativa} onClick={aoAbrir} title={`Mostrar só os vídeos de ${nome}`}>
        <span className="pasta-nome">{nome}</span>
        <span className="pasta-meta">{n ? `${n} vídeo${n > 1 ? "s" : ""}` : "Pasta vazia: mova vídeos para cá"}</span>
      </button>
      <div className="acoes">
        <button ref={bt} type="button" className="bt bt-fantasma bt-icone bt-pequeno bt-mais" aria-haspopup="menu" aria-expanded={aberto}
          aria-label={`Mais ações da pasta ${nome}`} title="Mais ações da pasta" onClick={() => setAberto(a => !a)}>
          <Ellipsis className="ico" />
        </button>
        {aberto && (
          <Menu rotulo={`Ações da pasta ${nome}`} classe="menu-pasta" aoFechar={fechar}>
            <button type="button" role="menuitem" onClick={aoAbrir}>
              <FolderOpen className="ico" /><span className="mi"><span>Abrir</span><small>mostra só os vídeos desta pasta</small></span>
            </button>
            <button type="button" role="menuitem" onClick={aoRenomear}>
              <Pencil className="ico" /><span className="mi"><span>Renomear pasta</span></span>
            </button>
            <hr />
            <button type="button" role="menuitem" className="perigo" onClick={() => aoApagar("so")} data-fn="barra_apagar_pasta">
              <Folder className="ico" /><span className="mi"><span>Apagar só a pasta</span><small>os vídeos voltam para a lista</small></span>
            </button>
            <button type="button" role="menuitem" className="perigo" onClick={() => aoApagar("tudo")} data-fn="barra_apagar_pasta">
              <Trash2 className="ico" /><span className="mi"><span>Apagar a pasta e os vídeos</span><small>os vídeos vão para a Lixeira</small></span>
            </button>
          </Menu>
        )}
      </div>
    </div>
  );
}

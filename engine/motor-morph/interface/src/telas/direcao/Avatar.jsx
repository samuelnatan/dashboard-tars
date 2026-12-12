// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Info, Upload, User } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { enviarAvatar } from "./dados.js";

const POSICOES = [["inf_dir", "Inferior direito"], ["inf_esq", "Inferior esquerdo"], ["sup_dir", "Superior direito"], ["sup_esq", "Superior esquerdo"]];

export default function Avatar({ id, p, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const [a, setA] = useState(() => ({ ligado: false, posicao: "inf_dir", tamanho: 0.26, cenas: "", ...((p.entrada || {}).avatar || {}) }));
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const arq = useRef(null);
  const mexer = campos => setA(x => ({ ...x, ...campos }));

  const enviar = async ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    setEnviando(true);
    setMsg(`Enviando ${(f.size / 2 ** 20).toFixed(0)} MB…`);
    try { const j = await enviarAvatar(id, f); setMsg("Vídeo recebido: " + j.arquivo); }
    catch (er) { setMsg(""); avisar(er.message, "erro"); }
    finally { setEnviando(false); }
  };
  const aplicar = async () => {
    setSalvando(true);
    try { await configurar(id, { avatar: { ligado: a.ligado, posicao: a.posicao, tamanho: a.tamanho, cenas: a.cenas } }); avisar("Avatar aplicado."); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setSalvando(false); }
  };
  const dir = a.posicao.endsWith("dir"), sup = a.posicao.startsWith("sup");
  const caixa = { width: `${a.tamanho * 100}%`, left: dir ? undefined : "3%", right: dir ? "3%" : undefined, top: sup ? "4%" : undefined, bottom: sup ? undefined : "17%" };

  return (
    <section className="cartao compacto">
      <div className="cartao-cab"><span className="rotulo">Avatar</span><User className="ico ico-p" /></div>
      <div className="dv-avatar-linha">
        <span className="dv-avatar-vazio" aria-hidden="true"><User className="ico ico-p" /></span>
        <span className="dv-pers-txt"><span className="dv-pers-nome">{a.ligado ? "Avatar ligado" : "Sem avatar"}</span>
          <span className="texto-p">{a.ligado ? "Apresentador no canto do vídeo, sincronizado com a narração." : "Desligado: nada é autenticado nem gerado."}</span></span>
      </div>
      <label className="dv-chave"><span>Inserir avatar</span><input type="checkbox" checked={a.ligado} onChange={ev => mexer({ ligado: ev.target.checked })} /></label>
      <div className="proj-aviso"><Info className="ico ico-p" />
        <p>Gere o avatar com a <strong>mesma narração</strong> do projeto (por exemplo no HeyGen, com o áudio exportado) e importe o vídeo aqui. O adaptador direto do HeyGen está pendente.</p></div>

      <div className="dv-sep" aria-hidden="true" />
      <div className="dv-cg"><span className="rotulo">Vídeo do avatar</span>
        <button type="button" className="campo dv-sel" onClick={() => arq.current && arq.current.click()} disabled={enviando || bloqueado}>
          <Upload className="ico ico-p" /><span>{enviando ? "Enviando…" : "Escolher arquivo (MP4, MOV, WEBM)"}</span></button>
        <input ref={arq} type="file" accept="video/*" hidden onChange={enviar} aria-label="Escolher o vídeo do avatar" />
        <span className="texto-p" role="status">{msg}</span></div>
      <label className="dv-cg"><span className="rotulo">Posição</span>
        <select className="campo" value={a.posicao} onChange={ev => mexer({ posicao: ev.target.value })}>
          {POSICOES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select></label>
      <label className="dv-cg"><span className="rotulo">Tamanho: {Math.round(a.tamanho * 100)}% da largura</span>
        <input type="range" min={0.15} max={0.45} step={0.01} value={a.tamanho} onChange={ev => mexer({ tamanho: +ev.target.value })} /></label>
      <label className="dv-cg"><span className="rotulo">Cenas em que aparece (vazio = todas)</span>
        <input className="campo" placeholder="ex.: 1, 42, 84" value={a.cenas || ""} onChange={ev => mexer({ cenas: ev.target.value })} /></label>
      <div className="dv-av-previa" aria-label="Prévia da posição do avatar" role="img">
        <span className="dv-av-caixa" style={caixa}>avatar</span>
      </div>
      <p className="texto-p">O avatar fica acima da área da legenda. Alterar o avatar refaz só o render; a narração fica.</p>
      <div className="fila">
        <button type="button" className="bt bt-pequeno bt-principal" onClick={aplicar} disabled={bloqueado || salvando}>{salvando ? "Aplicando…" : "Configurar avatar"}</button>
      </div>
    </section>
  );
}

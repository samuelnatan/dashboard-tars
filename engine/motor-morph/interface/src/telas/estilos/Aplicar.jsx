// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { api } from "../../api.js";
import { U, configurar } from "../../projeto.js";
import { hrefDe } from "../../rota.js";

// mesma regra da tela atual: projeto de cortes ou produzindo agora não entra na lista
const recebe = p => p && p.modo !== "cortes" && p.estado !== "rodando";
const listaDe = r => (Array.isArray(r) ? r : (r && (r.projetos || r.itens)) || []);

export default function Aplicar({ e, fixo, aoFechar }) {
  const avisar = useAvisar();
  const [projs, setProjs] = useState(fixo ? [] : null);
  const [erro, setErro] = useState("");
  const [alvo, setAlvo] = useState(fixo || "");
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState("");

  const carregar = useCallback(async () => {
    if (fixo) return;
    setErro("");
    setProjs(null);
    try {
      const l = listaDe(await api("/api/projetos")).filter(recebe);
      setProjs(l);
      setAlvo(a => (l.some(p => p.nome === a) ? a : l[0] ? l[0].nome : ""));
    } catch (err) {
      setErro(err.message || String(err));
    }
  }, [fixo]);
  useEffect(() => { carregar(); }, [carregar]);

  const aplicar = async () => {
    if (!alvo || ocupado) return;
    setOcupado(true);
    try {
      const d = await api("/api/projetos/" + U(alvo));
      if (d.estado === "rodando") throw new Error("Esse projeto está produzindo agora. Espere terminar ou pare na Fila.");
      const prontas = ((d.etapas || []).find(x => x.nome === "render_cenas") || {}).status === "ok";
      // cenas já produzidas: o primeiro toque só avisa, o segundo troca
      if (prontas && confirmar !== alvo) { setConfirmar(alvo); return; }
      await configurar(alvo, { motion: { ...((d.entrada || {}).motion || {}), estilo: e.id, cores: e.cores, paleta: (e.paletas || [])[0] || null } });
      avisar(`Estilo "${e.nome}" aplicado.`);
      aoFechar();
      location.href = hrefDe(`/p/${U(alvo)}/motion`);
    } catch (err) {
      avisar(err.message || String(err), "erro");
    } finally {
      setOcupado(false);
    }
  };

  const pede = !!confirmar && confirmar === alvo;
  const pe = (
    <>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={aplicar} disabled={ocupado || !alvo} data-fn="es_aplicar">
        {ocupado ? "Aplicando…" : pede ? "Trocar mesmo assim" : "Aplicar ao projeto"}
      </button>
    </>
  );

  return (
    <Janela titulo={`Usar "${e.nome}" num projeto`} aoFechar={aoFechar} pe={pe}>
      {fixo ? (
        <p className="texto-2">O estilo vai para o projeto <strong>{fixo}</strong>.</p>
      ) : erro ? (
        <div className="es-alerta" role="alert">
          <p className="dica-erro">Não deu para ler a lista de projetos: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
        </div>
      ) : projs === null ? (
        <p className="texto-2">Carregando os projetos…</p>
      ) : !projs.length ? (
        <p className="texto-2">Nenhum projeto pode receber o estilo agora. Crie um vídeo para aplicar o estilo (projeto produzindo não entra na lista).</p>
      ) : (
        <label className="es-campo">
          <span>Projeto</span>
          <select className="campo" value={alvo} onChange={ev => setAlvo(ev.target.value)} disabled={ocupado}>
            {projs.map(p => <option key={p.nome} value={p.nome}>{p.titulo || p.nome}</option>)}
          </select>
        </label>
      )}
      {pede && (
        <p className="es-confirma" role="alert">As cenas deste projeto já foram produzidas. Trocar o estilo refaz as cenas de motion no próximo render. Toque em "Trocar mesmo assim" para continuar.</p>
      )}
      <p className="texto-p es-nota">A quantidade de motion se ajusta na etapa Motion de cada projeto.</p>
    </Janela>
  );
}

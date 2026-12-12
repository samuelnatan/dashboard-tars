// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { lerProjetos, usarSeu } from "./dados.js";

const idDe = p => p.nome || p.id;

export default function JanelaUsar({ arquivo, aoFechar }) {
  const avisar = useAvisar();
  const [ps, setPs] = useState(null);
  const [erro, setErro] = useState("");
  const [alvo, setAlvo] = useState("");
  const [indo, setIndo] = useState(false);

  const ler = useCallback(async () => {
    setErro("");
    try {
      const l = (await lerProjetos()).filter(idDe);
      setPs(l);
      setAlvo(l[0] ? idDe(l[0]) : "");
    } catch (e) { setErro(e.message || String(e)); }
  }, []);
  useEffect(() => { ler(); }, [ler]);

  async function usar() {
    setIndo(true);
    try {
      await usarSeu(arquivo, alvo);
      avisar("Som colocado nos efeitos do projeto.");
      aoFechar();
    } catch (e) {
      avisar(e.message || String(e), "erro");
      setIndo(false);
    }
  }

  return (
    <Janela titulo={`Usar "${arquivo}" num projeto`} aoFechar={aoFechar} pe={<>
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="bt bt-principal" onClick={usar} disabled={indo || !alvo}>{indo ? "Colocando…" : "Usar"}</button>
    </>}>
      <p className="texto-2 sn-intro">O som vai para os efeitos do projeto, com a fonte e a licença.</p>
      {erro ? (
        <div className="bb-erro" role="alert"><span>Não deu para ler os seus projetos: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button></div>
      ) : !ps ? (
        <p className="texto-p" role="status">Lendo os seus projetos…</p>
      ) : !ps.length ? (
        <p className="texto-2">Crie um projeto primeiro. <a href={hrefDe("/")}>Ir para o Início</a></p>
      ) : (
        <label className="sn-campo-bloco"><span className="rotulo">Projeto</span>
          <select className="campo" value={alvo} onChange={ev => setAlvo(ev.target.value)}>
            {ps.map(p => <option key={idDe(p)} value={idDe(p)}>{p.titulo || idDe(p)}</option>)}
          </select>
        </label>
      )}
    </Janela>
  );
}

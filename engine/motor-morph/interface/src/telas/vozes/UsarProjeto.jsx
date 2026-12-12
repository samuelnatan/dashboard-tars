// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Video } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { cfgProjeto } from "./comum.js";
import { lerProjetos, usarNarracao } from "./dados.js";

// a narração vira a do projeto escolhido; projeto em produção fica de fora, como na tela atual
export default function UsarProjeto({ job, v, aoFechar }) {
  const avisar = useAvisar();
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState("");
  const carregar = useCallback(async () => {
    setErro("");
    setLista(null);
    try { setLista((await lerProjetos()).filter(p => p.estado !== "rodando")); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const usar = async p => {
    setEnviando(p.nome);
    try {
      await usarNarracao(p.nome, job, cfgProjeto(v));
      avisar("Narração usada no projeto.");
      aoFechar();
    } catch (e) {
      avisar(e.message, "erro");
      setEnviando("");
    }
  };
  return (
    <Janela titulo="Usar esta narração num projeto" aoFechar={aoFechar} pe={<button type="button" className="bt" onClick={aoFechar}>Cancelar</button>}>
      <p className="texto-p">Ela vira a narração do projeto (a voz anterior é trocada).</p>
      {erro && (
        <div className="erro-carga" role="alert">
          <span className="texto-p">Não deu para ler os projetos: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {!erro && !lista && <p className="texto-p" role="status">Lendo os projetos…</p>}
      {lista && !lista.length && <p className="texto-p">Nenhum projeto parado. Espere a produção terminar ou crie um projeto.</p>}
      {lista && lista.length > 0 && (
        <ul className="linhas usar-lista" data-fn="vz_usar_narracao">
          {lista.map(p => (
            <li key={p.nome}>
              <button type="button" className="linha usar-linha" onClick={() => usar(p)} disabled={!!enviando}>
                <Video className="ico ico-p" />
                <span className="linha-texto">
                  <span className="linha-titulo">{p.titulo || p.nome}</span>
                  {p.estado && <span className="linha-meta">{enviando === p.nome ? "Usando…" : p.estado}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Janela>
  );
}

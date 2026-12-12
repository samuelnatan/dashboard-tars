// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect } from "react";
import { inicioDe } from "../../casco/conversa/dados.js";

// "/p/<vídeo>" sem etapa: abre a etapa certa dele (roteiro, voz, produção, entrega, cortes...), como P.inicio na tela anterior
export default function Abrir({ params, fila, ir }) {
  const lista = fila.dados && fila.dados.projetos;
  const p = (lista || []).find(x => x.nome === params.id);
  // vídeo que a fila não traz (arquivado ou apagado) cai em Projetos, onde dá para achá-lo
  useEffect(() => { if (lista) ir(p ? inicioDe(p) : "/projetos"); }, [lista, p, ir]);
  return fila.erro && !lista
    ? <div className="vazio" role="alert"><h3>Não deu para abrir o vídeo</h3><p>{fila.erro}</p><button type="button" className="bt" onClick={fila.recarregar}>Tentar de novo</button></div>
    : <p className="texto-p" role="status">Abrindo o vídeo…</p>;
}

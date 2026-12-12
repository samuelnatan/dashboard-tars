// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import Janela from "../../casco/Janela.jsx";

// a nota não salvou: pergunta antes de jogar fora o que foi escrito (no lugar da janela de confirmação do Oráculo antigo)
export default function Descartar({ erro, aoResponder }) {
  return (
    <Janela titulo="A nota não foi salva" aoFechar={() => aoResponder(false)}
      pe={<>
        <button type="button" className="bt bt-fantasma" onClick={() => aoResponder(false)}>Continuar editando</button>
        <button type="button" className="bt oc-perigo" onClick={() => aoResponder(true)}>Descartar e continuar</button>
      </>}>
      <div className="on-prosa">
        <p>Não deu para salvar a nota: {erro}</p>
        <p>Quer descartar as alterações e continuar? O que não foi salvo se perde.</p>
      </div>
    </Janela>
  );
}

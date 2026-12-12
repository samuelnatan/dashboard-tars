// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, TriangleAlert as AlertTriangle } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U, configurar, useProjeto } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { lerMotion, useAcao } from "./dadosPlano.js";
import PlanoCarga from "./PlanoCarga.jsx";
import MotionEstilos from "./MotionEstilos.jsx";
import MotionAjustes from "./MotionAjustes.jsx";
import "../../estilo/projeto-plano.css";

export default function Motion({ params }) {
  const id = params.id;
  const proj = useProjeto(id);
  return (
    <PlanoCarga id={id} etapa="motion" proj={proj}>
      {p => <Miolo p={p} id={id} recarregar={proj.recarregar} />}
    </PlanoCarga>
  );
}

function Miolo({ p, id, recarregar }) {
  const avisar = useAvisar();
  const [ocupado, rodar] = useAcao(avisar);
  const [base, setBase] = useState(null);
  const [erroBase, setErroBase] = useState("");
  const carregar = useCallback(() => {
    setErroBase("");
    lerMotion().then(setBase).catch(er => setErroBase(er.message || String(er)));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  // monta os campos com a entrada mais nova, para não apagar o que outra aba gravou
  const gravar = (nome, monta, msg) => rodar(nome, async () => {
    const e = (((await recarregar()) || p).entrada) || {};
    await configurar(id, monta(e));
    await recarregar();
    if (msg) avisar(msg);
  });
  const kit = { p, id, ocupado, rodar, gravar, avisar };

  return (
    <div className="pp-tela">
      {!base ? (
        erroBase ? (
          <div className="pp-erro" role="alert">
            <AlertTriangle className="ico ico-p" />
            <div>
              <p>Não consegui carregar os estilos de motion: {erroBase}</p>
              <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
            </div>
          </div>
        ) : <p className="texto-p pp-carregando" role="status">Carregando os estilos de motion…</p>
      ) : (
        <>
          <MotionEstilos {...kit} base={base} />
          <MotionAjustes {...kit} base={base} />
        </>
      )}
      <footer className="pp-rodape">
        <span className="texto-p">Cada escolha grava sozinha no projeto.</span>
        <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/material")}>Seguir para o Material<ArrowRight className="ico ico-p" /></a>
      </footer>
    </div>
  );
}

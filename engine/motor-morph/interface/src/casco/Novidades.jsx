// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { api } from "../api.js";
import Janela from "./Janela.jsx";

// "O que mudou" (NOVIDADES.md, rotas_atualizacao.novidades): abre sozinha na primeira vez depois de atualizar e pelo
// evento de janela "motor_morph:novidades" (clicar na versão no rodapé ou em Ajustes › Sobre)
export const abrirNovidades = () => window.dispatchEvent(new Event("motor_morph:novidades"));

export default function Novidades() {
  const [n, setN] = useState(null);
  const [aberta, setAberta] = useState(false);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    api("/api/atualizacao/novidades").then(r => {
      if (!vivo) return;
      setN(r);
      if (r.abrir) {
        setAberta(true);
        api("/api/atualizacao/novidades/vistas", {}).catch(() => {});  // recarregar a página não abre de novo
      }
    }, () => {});
    const abrir = () => {
      setErro(false);
      api("/api/atualizacao/novidades").then(r => { if (vivo) setN(r); }, () => { if (vivo) setErro(true); })
        .finally(() => { if (vivo) setAberta(true); });
    };
    window.addEventListener("motor_morph:novidades", abrir);
    return () => { vivo = false; window.removeEventListener("motor_morph:novidades", abrir); };
  }, []);
  const fechar = () => setAberta(false);
  const notas = (n && n.notas) || [];
  return (
    <AnimatePresence>
      {aberta && (
        <Janela key="novidades" titulo="O que mudou" aoFechar={fechar}
          pe={<button type="button" className="bt" onClick={fechar}>Fechar</button>}>
          <div className="novidades" data-fn="versao_notas_o_que_mudou">
            {notas.length ? notas.map(v => (
              <section key={v.versao}>
                <h3>Versão {v.versao}{v.versao === n.atual ? " · esta" : ""}</h3>
                <ul>{v.itens.map((item, i) => <li key={i}>{item}</li>)}</ul>
              </section>
            )) : <p className="texto-2">{erro ? "Não consegui buscar as notas agora. Tente de novo em instantes."
              : "As notas desta versão não estão disponíveis (falta o arquivo NOVIDADES.md na pasta do MOTOR MORPH)."}</p>}
          </div>
        </Janela>
      )}
    </AnimatePresence>
  );
}

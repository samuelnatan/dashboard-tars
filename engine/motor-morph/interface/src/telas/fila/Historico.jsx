// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Erro } from "./comuns.jsx";
import { AbasFila, Topo } from "./Topo.jsx";
import { lerEstado, lerHistoricoNavegador, siteCurto, tituloDe } from "./dados.js";
import "../../estilo/fila.css";

const SUB = "O que a geração no navegador já fez neste PC: o que chegou, o que foi recusado, as pausas e as conferências de login.";
const TIPOS = {
  entregue: ["selo selo-ok", "chegou"],
  recusada: ["selo selo-atraso", "recusada"],
  pausa: ["selo selo-atraso", "pausou"],
  continuou: ["selo", "continuou"],
  login_ok: ["selo selo-ok", "login conferido"],
  login_falhou: ["selo selo-atraso", "login não pegou"],
  reserva: ["selo selo-breve", "foi para a reserva"],
};
const dois = n => String(n).padStart(2, "0");
const dia = t => {
  const d = new Date(t * 1000), hoje = new Date(), ontem = new Date(Date.now() - 864e5);
  const mesmo = o => d.toDateString() === o.toDateString();
  return mesmo(hoje) ? "Hoje" : mesmo(ontem) ? "Ontem" : `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
};
const hora = t => { const d = new Date(t * 1000); return `${dois(d.getHours())}:${dois(d.getMinutes())}`; };
const dataCompleta = t => { const d = new Date(t * 1000); return `${dia(t) === "Hoje" || dia(t) === "Ontem" ? dia(t).toLowerCase() : dia(t)}, ${hora(t)}`; };

// o resto da linha em palavras: arquivo, projeto e o texto do servidor
const detalhe = (i, projetos) => [i.arquivo, i.projeto && `cena de ${tituloDe(projetos, i.projeto)}`, i.texto].filter(Boolean).join(" · ");

export default function Historico({ fila }) {
  const [h, setH] = useState(null);
  const [erro, setErro] = useState("");
  const ler = useCallback(async () => {
    try { setH(await lerHistoricoNavegador()); setErro(""); } catch (x) { setErro(x.message || String(x)); }
  }, []);
  useEffect(() => {
    ler();
    const t = setInterval(() => { if (!document.hidden) ler(); }, 10000);
    return () => clearInterval(t);
  }, [ler]);

  const est = lerEstado(fila && fila.dados), projetos = est.projetos;
  const itens = (h && Array.isArray(h.itens) ? h.itens : []);
  const grupos = [];
  itens.forEach(i => {
    const nome = dia(i.quando), g = grupos[grupos.length - 1];
    if (g && g.nome === nome) g.itens.push(i); else grupos.push({ nome, itens: [i] });
  });

  return (
    <div className="conteudo fl-tela">
      <Topo titulo="Histórico" sub={SUB} faixa="lista o que a geração no navegador já fez neste PC: o que chegou, o que foi recusado, as pausas e as conferências de login." />
      <AbasFila atual="historico" esperando={est.esperando} />
      {erro && <Erro texto="Não deu para ler o histórico" msg={erro} aoTentar={ler} />}
      {!h ? (!erro && <p className="texto-p" role="status">Lendo o histórico…</p>) : (
        <section className="cartao" aria-label="Histórico da geração no navegador" data-fn="fi_historico_navegador">
          <div className="pilha">
            {!itens.length && (
              <p className="texto-p" role="status">Ainda nada por aqui. O histórico começou a ser guardado nesta versão: o que a extensão entregar daqui para a frente aparece nesta lista.</p>
            )}
            {grupos.map(g => (
              <div key={g.nome} className="pilha">
                <h2 className="titulo-secao">{g.nome}</h2>
                <ul className="pilha fl-hist-lista">
                  {g.itens.map((i, k) => {
                    const [classe, texto] = TIPOS[i.tipo] || ["selo", i.tipo];
                    return (
                      <li key={`${i.quando}-${k}`} className="fila fl-hist-linha">
                        <time className="linha-meta" dateTime={new Date(i.quando * 1000).toISOString()}>{hora(i.quando)}</time>
                        <span className={classe}>{texto}</span>
                        <span className="linha-titulo">{siteCurto(i.site)}</span>
                        <span className="texto-p fl-quebra-texto">{detalhe(i, projetos)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <p className="texto-p">
              {h.desde ? `Guardado desde ${dataCompleta(h.desde)}. ` : ""}Aparecem os 200 mais novos.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}

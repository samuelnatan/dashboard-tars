// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useRef } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, Info } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Faixa from "./Faixa.jsx";
import Logins from "./Logins.jsx";
import Notas from "./Notas.jsx";
import OraculoTopo from "./OraculoTopo.jsx";
import { useOraculo } from "./dados.js";
import { entrada, useFaixa } from "./comum.js";
import { corDe } from "./acoes.js";
import "../../estilo/oraculo.css";
import "../../estilo/oraculo-canais.css";
import "../../estilo/oraculo-notas.css";

// Notas e Cofre do canal escolhido: as notas em Markdown, os prints e os logins
export default function NotasCofre({ query }) {
  const oraculo = useOraculo(query);
  const reduzir = useReducedMotionConfig();
  const [faixa, setFaixa] = useFaixa("motor_morph.faixa.oraculo-notas");
  const { canal, salvar, escolher, recarregar } = oraculo;
  const conhecidos = useRef(new Map());
  const fila = useRef(Promise.resolve());
  const descarregar = useRef(null);

  // o registro mais novo de cada canal fica aqui: a nota grava sozinha em segundo plano e não pode partir de uma cópia velha
  const id = canal ? canal.id : "";
  if (canal) {
    const c = conhecidos.current.get(id);
    if (!c || (canal.revision || 0) >= (c.revision || 0)) conhecidos.current.set(id, canal);
  }

  // ultimo e gravar são presos ao canal em que nasceram: se o endereço trocar de canal com uma nota por salvar,
  // a nota do canal antigo ainda grava no canal antigo, nunca no novo
  const ultimo = useCallback(() => conhecidos.current.get(id) || null, [id]);
  // uma gravação de cada vez: o servidor só aceita quem leu a revisão mais nova
  const gravar = useCallback(mudar => {
    const passo = fila.current.then(async () => {
      const atual = conhecidos.current.get(id);
      if (!atual) throw new Error("Escolha um canal primeiro.");
      const salvo = await salvar(mudar(atual));
      conhecidos.current.set(id, salvo);
      return salvo;
    });
    fila.current = passo.catch(() => {});
    return passo;
  }, [id, salvar]);
  const registrar = useCallback(fn => { descarregar.current = fn; }, []);
  // antes de trocar de canal, a nota aberta grava o que falta (ou pergunta se descarta)
  const trocar = useCallback(async id => {
    if (descarregar.current && !(await descarregar.current())) return;
    escolher(id);
  }, [escolher]);

  const pronto = !oraculo.carregando && !(oraculo.erro && !oraculo.canais.length);

  return (
    <div className="or-tela">
      <OraculoTopo atual="/oraculo/notas" titulo="Notas e Cofre" oraculo={{ ...oraculo, escolher: trocar }}
        subtitulo={canal ? `As notas, os prints e os logins de ${canal.name}.` : "Escolha um canal para ver as notas, os prints e os logins dele."}>
        <a className="or-volta" href={hrefDe("/oraculo")}><ArrowLeft className="ico ico-p" aria-hidden="true" />Carteira de canais</a>
        <button type="button" className="bt bt-fantasma bt-icone" aria-expanded={faixa} onClick={() => setFaixa(!faixa)}
          aria-label="O que esta tela faz" title="O que esta tela faz">
          <Info className="ico" />
        </button>
      </OraculoTopo>

      <Faixa aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> guarda as notas do canal em pastas (texto em Markdown, com prints e arquivos) e, ao lado, os logins dele.
        A nota grava sozinha enquanto você escreve. Tudo fica na pasta do MOTOR MORPH, neste computador.
      </Faixa>

      {pronto && !canal && (
        <motion.section className="cartao" aria-label="Escolher um canal" {...entrada(reduzir, 0, true)}>
          <h2 className="titulo-secao">Escolha um canal</h2>
          <p className="texto-p">As notas e os logins são de um canal de cada vez.</p>
          {oraculo.canais.length ? (
            <ul className="oc-escolher">
              {oraculo.canais.map((c, i) => (
                <motion.li key={c.id} {...entrada(reduzir, Math.min(i, 8))}>
                  <button type="button" className="bt" onClick={() => escolher(c.id)}>
                    <i className={"oc-ponto oc-cor-" + corDe(c)} aria-hidden="true" />
                    <span className="reticencias">{c.name}</span><small>{c.platform}</small>
                  </button>
                </motion.li>
              ))}
            </ul>
          ) : (
            <p className="texto-p oc-escolher">Ainda não há canais. Crie o primeiro na <a className="or-volta" href={hrefDe("/oraculo")}>Carteira de canais</a>.</p>
          )}
        </motion.section>
      )}

      {canal && (
        <Notas key={canal.id} canal={canal} gravar={gravar} ultimo={ultimo} recarregar={recarregar} registrar={registrar}>
          <Logins canal={canal} gravar={gravar} recarregar={recarregar} />
        </Notas>
      )}
    </div>
  );
}

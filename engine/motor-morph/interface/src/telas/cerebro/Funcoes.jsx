// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { LayoutGroup, motion } from "motion/react";
import { CheckCheck, Clapperboard, FileText, Image as Imagem, Info, SlidersHorizontal } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { PRECISA, PRESET_NOME, QUE, lojaAV, prog, useLoja } from "./dados.js";
import { Breve, Chave, Seletor, opsPara, useEntrada } from "./comum.jsx";
import AvisosTeste from "./AvisosTeste.jsx";
import { estaFora } from "../../dados.js";

function Estado({ modelo, av }) {
  if (!modelo) return <span className="selo selo-breve">desligado</span>;
  const a = av.find(x => x.prog === prog(modelo));
  if (!a) return <span className="selo selo-breve">ainda não testado</span>;
  if (a.estado === "testando") return <span className="selo">testando…</span>;
  return a.estado === "ok" ? <span className="selo selo-ok">Pronto</span> : <span className="selo selo-atraso" title={a.msg}>Não respondeu</span>;
}

const nomeCurto = f => String(f.nome || f.id).replace(/ \(.*/, "");
// o que acontece quando o Claude falta, dito na linha da função (11/12)
const NOTA = {
  escrita: <span data-fn="ia_pesquisa_sem_web_assume">Sem o Claude, a pesquisa vai para a sua IA mesmo sem web, com aviso.</span>,
  motion: <span data-fn="ia_motion_outras_ias">As suas outras IAs ficam de reserva do motion.</span>,
  visao: <span data-fn="ia_revisor_com_a_ia_da_pessoa">Sem o Claude no PC, a revisão das imagens usa esta IA.</span>,
};

export default function Funcoes({ c, escolhas, mudar, tarefa, setTarefa, aoPreset, aoMeuJeito, ocupado, refPrimeiro }) {
  const av = useLoja(lojaAV), entrada = useEntrada();
  const ig = c.inteligencia, preset = ig.preset || "", lista = ig.funcoes || [];
  const dir = lista.find(f => f.id === "diretor" && escolhas.diretor);
  const outras = lista.filter(f => f.id !== "diretor" && !f.a_implementar && escolhas[f.id] && !estaFora(f.id));
  const futuras = lista.filter(f => f.a_implementar && !estaFora(f.id));
  const ligadas = Object.values(escolhas).filter(v => v[0]).length;
  const meuJeito = preset === "personalizado" || !preset;
  const pilula = <motion.span layoutId="cb-preset-pilula" className="pilula" transition={{ type: "spring", stiffness: 420, damping: 36 }} />;

  return (
    <section className="cartao" aria-labelledby="cb-titulo-funcoes" data-fn="ce_do_meu_jeito">
      <div className="cartao-cab cb-cab-quebra">
        <div className="cb-cartao-titulo">
          <SlidersHorizontal className="ico" aria-hidden="true" />
          <h2 className="titulo-secao" id="cb-titulo-funcoes">Quem faz cada função</h2>
          <span className="texto-p">· {ligadas} {ligadas === 1 ? "ligada" : "ligadas"}</span>
        </div>
      </div>

      <LayoutGroup id="cb-presets">
        <div className="segmentos seg-pilula cb-modo" role="group" aria-label="Jeito de escolher" data-fn="ia_ordem_por_validada">
          {Object.keys(ig.presets || {}).map(p => (
            <button key={p} type="button" className={preset === p ? "ativo" : ""} aria-pressed={preset === p} disabled={!!ocupado} onClick={() => aoPreset(p)}>
              {preset === p && pilula}<span className="seg-texto">{PRESET_NOME[p] || p}</span>
            </button>
          ))}
          <button type="button" className={meuJeito ? "ativo" : ""} aria-pressed={meuJeito} onClick={aoMeuJeito} title="Escolha nas caixas abaixo e salve" data-fn="ce_do_meu_jeito">
            {meuJeito && pilula}<span className="seg-texto">Do meu jeito</span>
          </button>
        </div>
      </LayoutGroup>
      <p className="texto-p cb-dica">Defina o que cada IA faz. Cada uma trabalha na função em que é melhor e, quando uma falha (cota, login ou outro erro), a reserva escolhida para a função assume.</p>

      <div className="cb-aviso cb-lilas em-breve" aria-disabled="true" data-fn="ce_cerebro_minimo">
        <span className="cb-aviso-ico"><Info className="ico" aria-hidden="true" /></span>
        <p className="cb-aviso-texto">
          <strong>IA de texto mínima: use um modelo de topo para o Diretor <Breve /></strong>
          Ele planeja e confere o vídeo inteiro. Modelo mais fraco só nas funções de rotina. Exceção: um modelo local treinado para o MOTOR MORPH.
        </p>
      </div>

      <AvisosTeste />

      <div className="cb-opcao-linha">
        <p className="cb-opcao-texto"><strong>Escolher o modelo pela tarefa</strong>Produção e conserto sempre no modelo mais forte; tarefas simples num modelo mais leve. Vale quando você salvar.</p>
        <div className="cb-chave-linha">
          <span>{tarefa ? "Ligado" : "Desligado"}</span>
          <Chave ligada={tarefa} aoMudar={setTarefa} rotulo="Escolher o modelo pela tarefa" data-fn="ce_modelo_tarefa" />
        </div>
      </div>

      <div className="cb-opcao-linha" data-fn="pr_roteiro_modelo_fixo_sonnet">
        {/* na gratuita o roteiro não fica preso ao Sonnet (roteiro_modelo.fixo): quem não tem o Claude também escreve */}
        {estaFora("turbo")
          ? <p className="cb-opcao-texto"><strong>Roteiro: segue a escolha abaixo</strong>No vídeo longo, o roteiro usa a IA escolhida nesta tela.</p>
          : <p className="cb-opcao-texto"><strong>Roteiro: Sonnet 5.5</strong>No vídeo longo, quem escreve o roteiro é sempre o Claude Sonnet 5.5, qualquer que seja a escolha abaixo. Se a cota dele acabar, o vídeo espera (não há reserva). Shorts e cortes seguem a escolha desta tela.</p>}
        {!estaFora("turbo") && <div className="cb-chave-linha"><span className="selo selo-ok">regra fixa</span></div>}
      </div>

      <div className="cb-funcoes">
        <div className="cb-funcao-cab" aria-hidden="true">
          <span className="rotulo">Função</span><span className="rotulo">Principal</span><span className="rotulo">Reserva · se a cota acabar</span><span className="rotulo">Estado</span>
        </div>

        {dir && (
          <motion.div className="cb-funcao cb-diretor" data-fn="ce_diretor" {...entrada(0)}>
            <div className="cb-funcao-nome">
              <span className="cb-funcao-ico"><Clapperboard className="ico" aria-hidden="true" /></span>
              <div className="linha-texto">
                <div className="linha-titulo">Diretor</div>
                <div className="linha-meta">acompanha, confere e só então libera a montagem</div>
              </div>
            </div>
            <Seletor rotulo="Principal" aria="Principal do Diretor" value={escolhas.diretor[0]} ops={opsPara(escolhas.diretor[0])} vazio="— desligado —" onChange={v => mudar("diretor", 0, v)} />
            <Seletor rotulo="Reserva" aria="Reserva do Diretor" value={escolhas.diretor[1]} ops={opsPara(escolhas.diretor[1])} vazio="— sem reserva —" onChange={v => mudar("diretor", 1, v)} />
            <span className="cb-funcao-estado"><Estado modelo={escolhas.diretor[0]} av={av} /></span>
            <div className="cb-diretor-pontos">
              <ol className="cb-pontos">
                <li><i>1</i>confere o plano com o seu pedido</li><li><i>2</i>aprova o roteiro antes da voz</li>
                <li><i>3</i>confere as cenas e os prompts</li><li><i>4</i>revisão final antes de entregar</li>
              </ol>
              <p className="texto-p">Ele não fica ligado o tempo todo: entra só nesses 4 pontos, para não gastar cota à toa. Se algo estiver errado, devolve para a IA da função com o motivo, e você vê isso na conversa.</p>
            </div>
          </motion.div>
        )}

        {outras.map((f, i) => (
          <motion.div key={f.id} className="cb-funcao" {...entrada(i + 1)}>
            <div className="cb-funcao-nome">
              <span className="cb-funcao-ico">{f.id === "escrita" ? <FileText className="ico" aria-hidden="true" /> : <CheckCheck className="ico" aria-hidden="true" />}</span>
              <div className="linha-texto">
                <div className="linha-titulo">{nomeCurto(f)}</div>
                <div className="linha-meta">{QUE[f.id] || ""}</div>
                {NOTA[f.id] && <div className="linha-meta">{NOTA[f.id]}</div>}
                {(f.precisa || []).some(p => PRECISA[p]) && (
                  <div className="cb-precisa">{(f.precisa || []).filter(p => PRECISA[p]).map(p => <span key={p} className="selo selo-breve">{PRECISA[p]}</span>)}</div>
                )}
              </div>
            </div>
            <Seletor rotulo="Principal" aria={`Principal: ${nomeCurto(f)}`} value={escolhas[f.id][0]} ops={opsPara(escolhas[f.id][0])} onChange={v => mudar(f.id, 0, v)} selRef={i === 0 ? refPrimeiro : undefined} />
            <Seletor rotulo="Reserva" aria={`Reserva: ${nomeCurto(f)}`} value={escolhas[f.id][1]} ops={opsPara(escolhas[f.id][1])} vazio="— sem reserva —" onChange={v => mudar(f.id, 1, v)} />
            <span className="cb-funcao-estado"><Estado modelo={escolhas[f.id][0]} av={av} /></span>
          </motion.div>
        ))}

        <div className="cb-funcoes-sub"><span className="rotulo">Ainda não ligadas</span></div>
        <div data-fn="ce_funcao_a_implementar" aria-disabled="true">
          {futuras.length === 0 && <p className="texto-p cb-vazio-linha">Nenhuma função esperando para ser ligada agora.</p>}
          {futuras.map(f => (
            <div key={f.id} className="cb-funcao em-breve">
              <div className="cb-funcao-nome">
                <span className="cb-funcao-ico"><FileText className="ico" aria-hidden="true" /></span>
                <div className="linha-texto"><div className="linha-titulo">{nomeCurto(f)}</div><div className="linha-meta">{QUE[f.id] || "a implementar"}</div></div>
              </div>
              <label className="cb-seletor"><span className="cb-rotulo-celula">Principal</span><select className="campo" disabled aria-label={`Principal: ${nomeCurto(f)}`}><option>a implementar</option></select></label>
              <span className="texto-p">—</span>
              <span className="cb-funcao-estado"><Breve /></span>
            </div>
          ))}
        </div>

        <div className="cb-funcao" data-fn="ce_gerador_imagens" aria-disabled="true">
          <div className="cb-funcao-nome cb-apagado">
            <span className="cb-funcao-ico"><Imagem className="ico" aria-hidden="true" /></span>
            <div className="linha-texto"><div className="linha-titulo">Gerador de imagens</div><div className="linha-meta">ChatGPT, Flow, Meta AI</div></div>
          </div>
          <label className="cb-seletor cb-apagado"><span className="cb-rotulo-celula">Principal</span><select className="campo" disabled aria-label="Gerador de imagens"><option>pendência</option></select></label>
          <a className="texto-p" href={hrefDe("/navegador")}>depende da extensão do navegador</a>
          <span className="cb-funcao-estado"><Breve /></span>
        </div>
      </div>
      <p className="texto-p cb-nota">Buscar na web e olhar imagens: só vai para a IA que sabe fazer isso. As outras são puladas sozinhas.</p>
    </section>
  );
}

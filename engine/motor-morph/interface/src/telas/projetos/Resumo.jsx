// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ArrowLeft, ArrowLeftRight, CircleCheck, Clock, Coins, Copy, Download, ExternalLink, Globe, Info, Lightbulb, MessageSquare, Package, Play, Smartphone, Sparkles, TriangleAlert } from "lucide-react";
import { useProjeto, U } from "../../projeto.js";
import { hrefDe } from "../../rota.js";
import { ETAPA_NOME, duracao, ehShort, estadoDe, fmt, fora, inicio, maiuscula, quando } from "./dados.js";

const STATUS = { ok: "feita", rodando: "em andamento", falhou: "parou aqui", pulada: "pulada" };
const Breve = () => <span className="selo selo-breve">em breve</span>;

// resumo de um projeto (protótipo 17): só o que o servidor devolve; o resto fica à vista como "em breve"
export default function Resumo({ id, item, aoDuplicar, ocupado }) {
  const { p, erro, recarregar } = useProjeto(id);
  if (erro && !p) return (
    <div className="pj-erro" role="alert">
      <p>Não deu para abrir o resumo: {erro}</p>
      <div className="fila">
        <button type="button" className="bt bt-pequeno" onClick={recarregar}>Tentar de novo</button>
        <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/projetos")}>Voltar aos vídeos</a>
      </div>
    </div>
  );
  if (!p) return <p className="texto-p" role="status">Abrindo o resumo…</p>;

  const l = { ...p, ...(item || {}), nome: id };
  const titulo = l.titulo || (p.entrada || {}).titulo || id;
  const e = estadoDe(l);
  const chars = (p.roteiro || {}).caracteres || l.chars;
  const q = quando(l.atualizado);
  const etapas = p.etapas || [];
  const feitas = etapas.filter(x => x.status === "ok").length;
  const entrega = hrefDe("/p/" + U(id) + "/entrega");
  const pronto = l.estado === "pronto";
  const dur = duracao(l);
  const curto = ehShort(l);

  return (
    <div className="resumo">
      <a href={hrefDe("/projetos")} className="voltar"><ArrowLeft className="ico ico-p" />Vídeos</a>
      <header className="topo-tela">
        <div className="proj-cab">
          <h1 className="titulo-cursivo proj-titulo">{titulo}</h1>
          <div className="fila proj-meta" role="status">
            <span className={pronto ? "selo selo-ok" : l.estado === "falhou" ? "selo selo-atraso" : "selo"}>
              {pronto && <CircleCheck className="ico" />}{e.titulo}{e.resto ? ` · ${e.resto}` : ""}
            </span>
            <span className="sep">·</span><span>{curto ? "Short 9:16" : "Vídeo longo 16:9"}</span>
            {chars ? <><span className="sep">·</span><span>Roteiro com {fmt(chars)} caracteres</span></> : null}
            {l.pasta && <><span className="sep">·</span><span>Pasta {l.pasta}</span></>}
            {q.texto && <><span className="sep">·</span><span>Atualizado {q.texto}</span></>}
          </div>
        </div>
        <div className="fila proj-acoes">
          <a className="bt bt-principal" href={hrefDe(inicio(l))}><ExternalLink className="ico" />Abrir no estúdio</a>
          {l.estado === "falhou" && <a className="bt" href={hrefDe("/fila")}><TriangleAlert className="ico" />Retomar ou ver o log na Fila</a>}
          <button type="button" className="bt" onClick={aoDuplicar} disabled={ocupado} data-fn="aj_duplicar_projeto" title="Mesmas escolhas, sem copiar arquivos">
            <Copy className="ico" />Duplicar configurações
          </button>
          <span className="fila em-breve" aria-disabled="true"><button type="button" className="bt" disabled><Sparkles className="ico" />Criar parecida a partir desta</button><Breve /></span>
        </div>
      </header>

      <div className="resumo-grade">
        <div className="resumo-col">
          <section className="cartao" aria-labelledby="pj-t-entregas">
            <div className="cartao-cab">
              <h2 className="titulo-secao cab-tit" id="pj-t-entregas"><Package className="ico" />Entregas</h2>
              <a className="bt bt-pequeno" href={entrega}><Download className="ico ico-p" />Baixar na Entrega</a>
            </div>
            <div className="bloco">
              {l.video || pronto ? (
                <div className="final">
                  <a className="final-mini" href={entrega} aria-label="Ver o vídeo final na Entrega">
                    <span className={curto ? "mini-916" : "mini-169 tom-noite"}>
                      <span className="mini-play"><span><Play className="ico" /></span></span>
                      <span className="mini-rotulo">{titulo}</span>
                      {dur && <span className="mini-duracao">{dur}</span>}
                    </span>
                  </a>
                  <div className="final-texto">
                    <span className="rotulo">Vídeo final</span>
                    <p className="final-titulo reticencias">{titulo}</p>
                    {dur && <p className="texto-p">Duração {dur}</p>}
                    {l.fechado && <p className="texto-p">Aprovado e fechado: só a exportação completa ficou neste projeto.</p>}
                    <p className="texto-p">Formato e tamanho do arquivo: ainda não disponível neste resumo.</p>
                    <div className="fila"><a className="bt bt-pequeno" href={entrega}><Download className="ico ico-p" />Baixar vídeo e legendas</a></div>
                  </div>
                </div>
              ) : (
                <p className="texto-p">O vídeo final ainda não saiu. Ele aparece aqui quando a produção terminar.</p>
              )}
            </div>
            <div className="bloco">
              <div className="bloco-cab"><span className="rotulo">Miniatura</span><a href={entrega}>Ver as opções na Entrega</a></div>
              <p className="texto-p">A prévia da miniatura ainda não está disponível neste resumo.</p>
            </div>
            <div className="bloco">
              <div className="bloco-cab">
                <span className="rotulo">Versões em outros idiomas</span>
                <span className="fila em-breve" aria-disabled="true"><button type="button" className="bt bt-pequeno bt-fantasma" disabled><Globe className="ico ico-p" />Novo idioma</button><Breve /></span>
              </div>
              <p className="texto-p">Ainda não disponível neste resumo.</p>
            </div>
            {!fora("shorts") && (
              <div className="bloco">
                <div className="bloco-cab">
                  <span className="rotulo">Shorts deste vídeo</span>
                  <span className="fila em-breve" aria-disabled="true"><button type="button" className="bt bt-pequeno bt-fantasma" disabled><Smartphone className="ico ico-p" />Criar Shorts deste vídeo</button><Breve /></span>
                </div>
                <p className="texto-p">Ainda não disponível: os Shorts feitos a partir deste vídeo ainda não ficam ligados a ele.</p>
              </div>
            )}
          </section>

          <section className="cartao" aria-labelledby="pj-t-coments">
            <div className="cartao-cab">
              <h2 className="titulo-secao cab-tit" id="pj-t-coments"><MessageSquare className="ico" />Comentários por trecho</h2>
              <Breve />
            </div>
            <p className="texto-p">Comentar um trecho do vídeo pronto ainda não existe. Por enquanto, fale com a Motor MORPH na conversa do vídeo.</p>
            <form className="novo-coment em-breve" aria-disabled="true" onSubmit={ev => ev.preventDefault()}>
              <input className="campo" type="text" disabled placeholder="Comentar este trecho…" aria-label="Novo comentário" />
              <button type="submit" className="bt" disabled>Comentar</button>
            </form>
          </section>
        </div>

        <div className="resumo-col">
          <section className="cartao" aria-labelledby="pj-t-decisoes">
            <div className="cartao-cab">
              <h2 className="titulo-secao cab-tit" id="pj-t-decisoes"><Clock className="ico" />Decisões e versões</h2>
            </div>
            {etapas.length ? (
              <ol className="tempo">
                {etapas.map((x, i) => (
                  <li className="marco" key={x.nome + i}>
                    <span className={"marco-ponto" + (x.status === "ok" ? " ok" : "")} />
                    <div className="marco-corpo">
                      <p className="marco-tit">{maiuscula(ETAPA_NOME[x.nome] || x.nome)}</p>
                      <p className="texto-p">{STATUS[x.status] || x.status || "ainda não feita"}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="texto-p">Nenhuma etapa feita ainda. Elas aparecem aqui conforme a produção anda.</p>
            )}
            <div className="cartao-pe">
              <span className="texto-p">{feitas} de {etapas.length} etapas feitas</span>
              <span className="fila em-breve" aria-disabled="true"><button type="button" className="bt bt-pequeno bt-fantasma" disabled><ArrowLeftRight className="ico ico-p" />Comparar versões do roteiro</button><Breve /></span>
            </div>
          </section>

          <section className="cartao" aria-labelledby="pj-t-custos">
            <div className="cartao-cab">
              <h2 className="titulo-secao cab-tit" id="pj-t-custos"><Coins className="ico" />Custos</h2>
              <Breve />
            </div>
            <p className="custo-nota"><Info className="ico ico-p" /><span>Ainda não disponível: o MOTOR MORPH ainda não registra a estimativa e o custo real de cada vídeo.</span></p>
            <span className="fila em-breve" aria-disabled="true"><button type="button" className="bt bt-pequeno" disabled>Registrar uma medição</button><Breve /></span>
          </section>

          <section className="cartao" aria-labelledby="pj-t-aprendeu">
            <div className="cartao-cab">
              <h2 className="titulo-secao cab-tit" id="pj-t-aprendeu"><Lightbulb className="ico" />O que a Motor MORPH aprendeu</h2>
              <Breve />
            </div>
            <p className="texto-p">Ainda não disponível neste resumo. As regras que a Motor MORPH aprende aparecem na conversa do vídeo, com Desfazer.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

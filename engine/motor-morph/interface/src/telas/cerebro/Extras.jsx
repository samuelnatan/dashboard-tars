// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Activity, ArrowRight, CheckCheck, Cpu, FileText, Image as Imagem, Info, LayoutGrid, Plug } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { Breve } from "./comum.jsx";

// o protótipo mostra a conferência em dois degraus; o servidor ainda não faz, então fica desligada
export function Degraus() {
  return (
    <section className="cartao" aria-labelledby="cb-titulo-degraus" aria-disabled="true">
      <div className="cartao-cab">
        <div className="cb-cartao-titulo"><CheckCheck className="ico" aria-hidden="true" /><h2 className="titulo-secao reticencias" id="cb-titulo-degraus">Conferência em dois degraus</h2></div>
        <div className="cb-chave-linha"><Breve /><button type="button" className="cb-chave" role="switch" aria-checked="false" aria-labelledby="cb-titulo-degraus" disabled aria-disabled="true" /></div>
      </div>
      <p className="texto-2 cb-p">A rotina usa o modelo menor da família do Diretor. O Diretor só entra quando precisa, e a sua cota rende mais.</p>
      <div className="cb-degraus cb-desligado">
        <div className="cb-degrau"><span className="rotulo">1º degrau · rotina</span><span className="cb-degrau-nome reticencias">Modelo menor do Diretor</span><span className="texto-p">Confere cena a cena</span></div>
        <ArrowRight className="ico" aria-hidden="true" />
        <div className="cb-degrau"><span className="rotulo">2º degrau · Diretor</span><span className="cb-degrau-nome reticencias">O próprio Diretor</span><span className="texto-p">Cenas recusadas</span></div>
      </div>
      <div className="cb-desligado cb-degraus-pe">
        <p className="texto-p">Quando muitas imagens caem, o Diretor escolhe a troca:</p>
        <div className="chips cb-trocas" aria-label="Trocas possíveis">
          <span className="chip"><Imagem className="ico" aria-hidden="true" />Esta foto</span>
          <span className="chip"><FileText className="ico" aria-hidden="true" />O dado na tela</span>
          <span className="chip"><LayoutGrid className="ico" aria-hidden="true" />O mapa</span>
        </div>
      </div>
    </section>
  );
}

export function ModeloLocal() {
  return (
    <section className="cartao" aria-labelledby="cb-titulo-local" data-fn="ce_llama_nativo" aria-disabled="true">
      <div className="cartao-cab">
        <div className="cb-cartao-titulo"><Cpu className="ico" aria-hidden="true" /><h2 className="titulo-secao" id="cb-titulo-local">Modelo local</h2></div>
        <Breve />
      </div>
      <p className="texto-2 cb-p">Roda na sua placa, sem internet e sem login. Divide a placa com a voz: uma tarefa pesada por vez.</p>
      <div className="cb-placa-info cb-desligado">
        <div className="cb-placa-linha"><span>Placa e memória usada</span><span>ainda não disponível</span></div>
        <div className="progresso"><span style={{ "--p": "0%" }} /></div>
      </div>
      <div className="cb-teste-pe">
        <p className="texto-p cb-teste-resultado">Ainda não dá para testar daqui.</p>
        <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Activity className="ico ico-p" aria-hidden="true" />Testar local <Breve /></button>
      </div>
    </section>
  );
}

export function OutrasIAs() {
  return (
    <section className="cartao" aria-labelledby="cb-titulo-guia">
      <div className="cartao-cab">
        <div className="cb-cartao-titulo"><Plug className="ico" aria-hidden="true" /><h2 className="titulo-secao" id="cb-titulo-guia">Outras IAs</h2></div>
        <span className="selo selo-breve">IA guia escreve</span>
      </div>
      <div className="cb-aviso cb-lilas em-breve" aria-disabled="true" data-fn="ce_cerebro_de_quem_pediu">
        <span className="cb-aviso-ico"><Info className="ico" aria-hidden="true" /></span>
        <p className="cb-aviso-texto">
          <strong>A IA de texto é quem pediu <Breve /></strong>
          Quando outra IA começa uma produção, ela é a IA guia: ela mesma escreve, com a cota dela. A sua assinatura só vale aqui no estúdio.
        </p>
      </div>
      <div className="cb-guia">
        <span className="rotulo">Instalar o plugue em outra IA</span>
        <p className="texto-p">Ela passa a ver a fila e a pedir vídeos ao MOTOR MORPH. A instalação faz cópia da configuração antiga e mora em IAs conectadas.</p>
        <a className="bt bt-pequeno" href={hrefDe("/conexoes/cerebros")}><Plug className="ico ico-p" aria-hidden="true" />Abrir IAs conectadas</a>
      </div>
    </section>
  );
}

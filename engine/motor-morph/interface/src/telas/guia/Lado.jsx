// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Cpu, Download, Keyboard, MessageCircle } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { ATALHOS, TELA } from "./dados.js";

// coluna do lado: só o que o Guia sabe de verdade; a placa desta máquina ainda não é lida pelo servidor
export default function Lado() {
  return (
    <aside className="gu-lado" aria-label="Informações rápidas">
      <section className="cartao compacto">
        <div className="cartao-cab"><span className="rotulo">Seu computador</span><Cpu className="ico ico-p texto-2" /></div>
        <dl className="gu-kv">
          <div><dt>Placa de vídeo</dt><dd className="gu-pendente">ainda não disponível</dd></div>
          <div><dt>Sistema da placa</dt><dd className="gu-pendente">ainda não disponível</dd></div>
          <div><dt>Narração</dt><dd>Voz local do MOTOR MORPH ou voz por API</dd></div>
          <div><dt>Processador</dt><dd>Só organização</dd></div>
        </dl>
        <button type="button" className="bt bt-pequeno gu-largo" disabled aria-disabled="true" data-fn="si_perfil_da_maquina">
          Medir o perfil da máquina <span className="selo selo-breve">em breve</span>
        </button>
        <p className="texto-p gu-dica">O estado da placa agora aparece no painel, à esquerda.</p>
      </section>

      <section className="cartao compacto">
        <div className="cartao-cab gu-cab-curta"><span className="rotulo">Atalhos</span><Keyboard className="ico ico-p texto-2" /></div>
        {ATALHOS.map(([nome, teclas]) => (
          <div className="gu-atalho" key={nome}>
            <span>{nome}</span>
            <span>{teclas.map(t => <kbd key={t}>{t}</kbd>)}</span>
          </div>
        ))}
      </section>

      <section className="cartao compacto gu-duvida">
        <div className="cartao-cab gu-cab-curta"><span className="rotulo">Ainda com dúvida?</span><MessageCircle className="ico ico-p texto-2" /></div>
        <p>A Motor MORPH responde com o passo a passo e abre a tela certa para você.</p>
        <button type="button" className="bt bt-principal" disabled aria-disabled="true">
          <MessageCircle className="ico" />Falar com a Motor MORPH <span className="selo selo-breve">em breve</span>
        </button>
        <a className="bt bt-fantasma" href={hrefDe(TELA.ajustes)} title="O botão fica em Ajustes">
          <Download className="ico" />Exportar diagnóstico
        </a>
      </section>
    </aside>
  );
}

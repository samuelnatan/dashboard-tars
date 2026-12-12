// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { ArrowRight, Box, LayoutList, MessageSquare, Palette, QrCode, Repeat, Sparkles, TrendingUp, Tv, UserRound, Zap } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useFora } from "../../dados.js";
import { useEntrada, useMenos } from "./dados.js";
import "../../estilo/mapa.css";

// pro: a versão não leva a função; tudo nesta tela ainda está sendo feito, então "em breve na Pro" (não vende o que não existe)
function Acao({ pro, vitrine, children, ...resto }) {
  const selo = <span className="selo selo-breve">{pro ? "em breve na Pro" : "em breve"}</span>;
  return pro && vitrine ? <a href={vitrine} className="bt bt-pequeno" {...resto}>{children}{selo}</a>
    : <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" {...resto}>{children}{selo}</button>;
}

function Cartao({ Icone, nome, frase, i, ponte, children }) {
  const entrada = useEntrada();
  const menos = useMenos();
  return (
    <motion.li className="cartao compacto eb-cartao" {...entrada(i)} whileHover={menos ? undefined : { y: -2, transition: { duration: 0.18 } }}>
      <span className="eb-ico"><Icone className="ico" /></span>
      <h3 className="eb-nome">{nome}</h3>
      <p className="texto-p eb-frase">{frase}</p>
      <div className="fila eb-acoes">
        {children}
        {ponte && <a href={hrefDe(ponte)} className="bt bt-pequeno bt-fantasma">Ver como vai ser<ArrowRight className="ico ico-p" /></a>}
      </div>
    </motion.li>
  );
}

// "O que vem aí": um cartão por função que ainda não tem tela própria; cada botão liga quando a função ficar pronta
export default function EmBreve() {
  const fora = useFora();
  const turbo = fora.includes("turbo");
  const ponteTurbo = turbo ? null : "/turbo"; // na versão sem o Turbo o próprio botão já abre a vitrine
  return (
    <div className="conteudo eb-tela">
      <header className="eb-cab">
        <h1 className="titulo-cursivo">O que vem aí</h1>
        <p className="subtitulo">Partes do MOTOR MORPH que ainda estão sendo construídas. Cada cartão diz o que ela vai fazer; o botão liga quando ela ficar pronta.{turbo && " O que tem o selo “em breve na Pro” vai chegar na versão paga."}</p>
      </header>

      <section className="eb-secao" aria-labelledby="eb-turbo">
        <h2 className="titulo-secao" id="eb-turbo">MOTOR MORPH Turbo{turbo && <> <span className="selo selo-breve">em breve na versão Pro</span></>}</h2>
        <ul className="eb-grade">
          <Cartao Icone={Zap} nome="Produção no Turbo" frase="Planeja, constrói e confere o vídeo inteiro de uma vez, sozinho." i={0} ponte={ponteTurbo}>
            <Acao pro={turbo} vitrine="#/turbo" data-fn="turbo_producao">Produzir</Acao>
          </Cartao>
          <Cartao Icone={Repeat} nome="Rotinas do canal" frase="Passos de produção salvos para cada canal, que rodam sozinhos." i={1} ponte={ponteTurbo}>
            <Acao pro={turbo} vitrine="#/oraculo/rotinas" data-fn="turbo_rotinas">Criar uma rotina</Acao>
          </Cartao>
          <Cartao Icone={Palette} nome="Criar estilo" frase="Importa, conserta e confere um estilo novo de animação. É a saída “Copiar o visual” do Mímico." i={2} ponte={ponteTurbo}>
            <Acao pro={turbo} vitrine="#/turbo" data-fn="turbo_kit_estilo">Criar um estilo</Acao>
          </Cartao>
          <Cartao Icone={Box} nome="Personagens 3D" frase="Cria e refina personagens para os motores 3D." i={3} ponte={ponteTurbo}>
            <Acao pro={turbo} vitrine="#/turbo" data-fn="turbo_personagens_3d">Criar um personagem</Acao>
          </Cartao>
          <Cartao Icone={TrendingUp} nome="Análise do canal" frase="Números e ideias do seu canal dentro do MOTOR MORPH." i={4} ponte={ponteTurbo}>
            <Acao pro={turbo} vitrine="#/turbo" data-fn="turbo_analise_youtube">Analisar o canal</Acao>
          </Cartao>
        </ul>
      </section>

      <section className="eb-secao" aria-labelledby="eb-celular">
        <h2 className="titulo-secao" id="eb-celular">No celular</h2>
        <ul className="eb-grade">
          <Cartao Icone={QrCode} nome="Ligar o celular" frase="Liga o celular ao MOTOR MORPH por um código." i={5}>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="celular_ligar">Ligar<span className="selo selo-breve">em breve</span></button>
          </Cartao>
          <Cartao Icone={LayoutList} nome="Projetos no celular" frase="A lista dos seus projetos, no celular." i={6}>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="celular_projetos">Ver os projetos<span className="selo selo-breve">em breve</span></button>
          </Cartao>
          <Cartao Icone={MessageSquare} nome="Conversa no celular" frase="O chat do projeto no celular: aprovar, ver a prévia e receber os avisos." i={7}>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="celular_chat">Abrir a conversa<span className="selo selo-breve">em breve</span></button>
          </Cartao>
        </ul>
      </section>

      <section className="eb-secao" aria-labelledby="eb-canais">
        <h2 className="titulo-secao" id="eb-canais">Canais, personagens e primeira vez</h2>
        <ul className="eb-grade">
          <Cartao Icone={Tv} nome="Canais" frase="Idioma, voz, molde, próximos títulos e regras de cada canal." i={8}>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="canais">Abrir os canais<span className="selo selo-breve">em breve</span></button>
          </Cartao>
          <Cartao Icone={UserRound} nome="Personagens" frase="A folha de expressões de cada personagem, onde ele vale e quando aparece com ou sem." i={9}>
            <Acao pro={fora.includes("shorts")} vitrine="#/personagens" data-fn="personagens_tela">Abrir os personagens</Acao>
          </Cartao>
          <Cartao Icone={Sparkles} nome="Assistente da primeira vez" frase="Confere a máquina, testa a IA de texto e grava a pasta dos vídeos." i={10}>
            <a href={hrefDe("/primeira-abertura")} className="bt bt-pequeno" data-fn="primeira_abertura_nova">Começar</a>
          </Cartao>
        </ul>
      </section>

      <section className="eb-secao" aria-labelledby="eb-comunidade">
        <h2 className="titulo-secao" id="eb-comunidade">Comunidade</h2>
        <ul className="eb-grade">
          <Cartao Icone={MessageSquare} nome="Pandorinha na comunidade" frase="Lê as conversas da comunidade e manda ao dono um resumo do que importa. Responde por texto, só a perguntas diretas." i={11}>
            {/* a comunidade é de quem tem a versão paga ("conta" fora = sem o login dela) */}
            <Acao pro={fora.includes("conta")} data-fn="comunidade_pandorinha_assistente">Chamar a Pandorinha</Acao>
          </Cartao>
          {/* versão sem o Mímico: a vitrine dele já é a demonstração */}
          <Cartao Icone={Sparkles} nome="Demonstração do Mímico" frase="Uma demonstração do Mímico para quem ainda não tem o MOTOR MORPH pago." i={12} ponte={fora.includes("mimico") ? null : "/mimico"}>
            {fora.includes("mimico") ? <a href="#/mimico" className="bt bt-pequeno" data-fn="mi_demo_vendas">Ver a demonstração</a>
              : <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" data-fn="mi_demo_vendas">Ver a demonstração<span className="selo selo-breve">em breve</span></button>}
          </Cartao>
        </ul>
      </section>
    </div>
  );
}

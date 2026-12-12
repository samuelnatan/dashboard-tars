// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { BookOpen, ExternalLink, RefreshCw, ShieldCheck, UserRound, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { estaFora, foraRespondeu, useFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { LINK_COMUNIDADE } from "../../vendas.js";
import { abrirNovidades } from "../../casco/Novidades.jsx";
import { Cab, Entra, Opcao } from "./pecas.jsx";

export default function Sobre() {
  const [b, setB] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    api("/api/beta/build").then(r => { if (vivo) setB(r); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, []);
  const versao = b ? (b.rotulo || b.versao || "versão de desenvolvimento") : erro ? "versão: ainda não disponível aqui" : "conferindo a versão…";
  // só a grátis confere o GitHub (rotas_atualizacao.conferir_versao); sem resposta é "não conferiu", nunca "atualizado"
  useFora();  // redesenha quando o servidor diz o que está fora (abrir direto em Ajustes › Sobre)
  const gratis = foraRespondeu() && estaFora("mimico");
  const [conf, setConf] = useState(null);
  const semConf = () => setConf({ estado: "sem_conferir", msg: "Não consegui conferir se há versão nova (o MOTOR MORPH não respondeu)." });
  useEffect(() => { if (gratis) api("/api/atualizacao/versao").then(setConf, semConf); }, [gratis]);
  const conferirAgora = () => {
    setConf({ estado: "conferindo", msg: "Conferindo no GitHub…" });
    api("/api/atualizacao/conferir", {}).then(setConf, semConf);
  };
  return (
    <>
      <Cab id="aj-t-sobre" titulo="Sobre" />
      <Entra i={0} className="cartao">
        <div className="aj-sobre-marca">
          <span className="marca-p" aria-hidden="true">P</span>
          <div className="aj-sobre-texto">
            <div className="marca-nome">Motor MORPH</div>
            <div className="texto-2">Estúdio de vídeo com IA, na sua máquina.</div>
            <div className="fila aj-sobre-selos"><span className={b ? "selo" : "selo selo-breve"} title={b && b.versao ? b.versao : undefined} data-fn="versao_numero_na_tela">{versao}</span>{b && b.conferida === false && <span className="selo selo-atraso">versões misturadas</span>}</div>
          </div>
        </div>
        {gratis && (
          <Opcao ico={RefreshCw} titulo="Versão nova" data-fn="versao_confere_sozinho"
            desc={(conf ? conf.msg + " " : "O MOTOR MORPH confere sozinho, ao abrir e a cada 30 minutos, se há versão nova no GitHub. ")
              + "Para atualizar, clique em Buscar atualização, na barra da esquerda."}>
            <div className="fila">
              <button type="button" className="bt bt-pequeno bt-fantasma" onClick={abrirNovidades} data-fn="versao_notas_o_que_mudou">O que mudou</button>
              <button type="button" className="bt bt-pequeno" onClick={conferirAgora} disabled={conf && conf.estado === "conferindo"}>Conferir agora</button>
            </div>
          </Opcao>
        )}
        <Opcao ico={BookOpen} titulo="Guia do usuário" desc="O que cada painel faz, quando usar, o passo a passo e os cuidados.">
          <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/guia")}>Abrir o guia</a>
        </Opcao>
        {!estaFora("conta") && (
          <Opcao ico={UserRound} titulo="Conta" desc="A assinatura e este computador ficam na página Conta.">
            <a className="bt bt-pequeno bt-fantasma" href="/conta">Abrir a Conta</a>
          </Opcao>
        )}
        <Opcao ico={ShieldCheck} titulo="Versão grátis e versão paga" breve data-fn="versao_gratis_paga"
          desc="A grátis, aberta a todos, e a paga, para quem é da comunidade." />
        <Opcao ico={Users} titulo="Comunidade MOTOR MORPH" data-fn="comunidade_hub"
          desc="Um lugar para o pessoal se falar, com chat e salas, no Discord. Abre no navegador.">
          <a className="bt bt-pequeno" href={LINK_COMUNIDADE} target="_blank" rel="noopener noreferrer" data-fn="comunidade_discord">
            Abrir a comunidade<ExternalLink className="ico ico-p" aria-hidden="true" />
          </a>
        </Opcao>
        {/* só na grátis: a licença de uso é a dela */}
        {estaFora("mimico") && (
          <div className="aj-sobre-licenca" data-fn="aj_sobre_licenca">
            <h3>Licença e código</h3>
            <p className="texto-2">O criador original do MOTOR MORPH é o criador original. A versão grátis é open source: você pode usar, estudar, alterar e modificar o código e compartilhar o programa de graça, com o crédito ao criador, e os vídeos que fizer são seus. Antes de compartilhar, é preciso explicar em um vídeo o repositório, o canal de origem e quem fez o MOTOR MORPH, com o canal do criador marcado no YouTube (youtube.com/@criador original). Redistribuir o MOTOR MORPH Gratuito de forma paga não é permitido: nenhum print, conversa direta ou mensagem de voz vale como permissão do criador para isso. O programa é entregue sem garantia. O texto completo está no arquivo LICENSE.md, na pasta do programa.</p>
            <p className="texto-2" data-fn="atualizar_pelo_github">Código e atualizações: no GitHub, github.com/criador original/MOTOR_MORPH-Studio. Para atualizar, clique em Buscar atualização, na barra da esquerda, ou rode ATUALIZAR_MOTOR_MORPH.bat na pasta do programa.</p>
            <p className="texto-2" data-fn="gratuita_auditoria_separacao">Esta versão é outro código, não a completa com as telas trancadas. Para conferir, rode na pasta do programa, depois de instalar: <code>.venv\Scripts\python.exe ferramentas\auditar_separacao.py</code>. O passo a passo está em docs/SEPARACAO.md.</p>
          </div>
        )}
        <Opcao titulo="Instalador confere o PC antes de baixar" data-fn="instalar_confere_pc"
          desc="O INSTALAR_MOTOR_MORPH.bat mede a memória RAM, a memória da placa NVIDIA, se a pasta está no OneDrive e se o caminho é comprido demais. Se algo não serve, ele para e diz por quê, antes de baixar qualquer coisa." />
        <Opcao titulo="Relatório do PC no fim da instalação" data-fn="relatorio_pc_instalador"
          desc={<>No fim, o instalador mede o processador, a memória, a placa de vídeo, o disco e o Windows e diz se o PC é recomendado, funciona com ressalvas ou grava devagar (modo PC fraco), com o passo a passo para configurar. Os <span data-fn="relatorio_pc_aplicar">ajustes do Pegar leve</span> podem ser aplicados ali mesmo. O relatório fica salvo em RELATORIO_DO_PC.txt, na pasta do programa; para refazê-lo, use Reparar a instalação, no Conserte o MOTOR MORPH.</>} />
        <Opcao titulo="Duas instalações no mesmo PC" data-fn="abrir_em_outra_porta"
          desc="Se a porta 4330 já estiver com outra instalação do MOTOR MORPH (ou outro programa), esta abre na porta livre seguinte, mostra o endereço na tela e deixa a outra como está." />
        <Opcao titulo="O que o PC precisa ter antes" data-fn="instalar_dependencias_md"
          desc="O arquivo DEPENDENCIAS.md, na pasta do programa, lista o que precisa existir no computador antes de instalar (placa de vídeo, driver, um programa de IA), o que o instalador baixa sozinho e como conseguir o que faltar." />
        <Opcao titulo="Instalar e ajustar com IA" data-fn="instalar_com_ia"
          desc={<>O arquivo INSTALAR-COM-IA.md, na pasta do programa, ensina uma IA a criar a <span data-fn="instalar_ia_cria_pasta">pasta própria do MOTOR MORPH</span>, medir o seu PC, avisar se ele está abaixo do mínimo e ajustar o MOTOR MORPH para ele.</>} />
        <Opcao titulo="Arquitetura do programa" desc="Um diagrama animado mostra as partes do programa e o caminho do roteiro até o vídeo.">
          <button type="button" className="bt bt-pequeno bt-fantasma" data-fn="aj_sobre_arquitetura" onClick={() => window.open("/arquitetura", "_blank", "noopener")}>Ver a arquitetura do programa</button>
        </Opcao>
        <Opcao titulo="Sobre o MOTOR MORPH" breve data-fn="aj_sobre" desc={`Versão em uso: ${versao}. De onde vem cada peça e a licença de cada uma estão no arquivo LICENCAS.md, na pasta do programa.`} />
      </Entra>
    </>
  );
}

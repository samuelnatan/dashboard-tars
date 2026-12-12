// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, AudioWaveform, BookOpen, Check, ChevronDown, Cpu, Database, Download, Images, RefreshCw, Search, Upload } from "lucide-react";
import "../../estilo/bibliotecas.css";
import { hrefDe } from "../../rota.js";
import { estaFora } from "../../dados.js";
import { conferirRepos } from "./dados.js";
import Abas from "./Abas.jsx";
import Explica, { Reabrir, useExplica } from "./Explica.jsx";
import Repos from "./Repos.jsx";

function MenuMais() {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (ref.current && !ref.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => { if (ev.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  return (
    <div className="mt-mais" ref={ref}>
      <button type="button" className="bt bt-fantasma" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>Mais<ChevronDown className="ico ico-p" /></button>
      <AnimatePresence>
        {aberto && (
          <motion.div className="mt-mais-menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            <a href={hrefDe("/estilos")}><Images className="ico ico-p" /><span className="mt-cresce">Ver em Estilos de animação</span></a>
            <a href={hrefDe("/bibliotecas/sons")}><AudioWaveform className="ico ico-p" /><span className="mt-cresce">Abrir a biblioteca de sons</span></a>
            {/* versão sem o Turbo: o endereço mostra a vitrine (App.jsx) */}
            <a href={hrefDe("/estilos/importar")} data-fn="es_estilo_novo_soltando_a_pasta">
              <Upload className="ico ico-p" /><span className="mt-cresce">Importar estilo</span><span className="selo selo-turbo">{estaFora("turbo") ? "⚡ só na Pro" : "⚡ MOTOR MORPH TURBO"}</span>
            </a>
            <a href={hrefDe("/guia?cap=cap-estilos")} data-fn="guia_ver_no_guia">
              <BookOpen className="ico ico-p" /><span className="mt-cresce">Ler o guia: Estilos e motion</span>
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Motores() {
  const explica = useExplica("motor_morph.faixa.motores");
  const [aba, setAba] = useState("motores");
  const [repos, setRepos] = useState(null);
  const [erro, setErro] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const [hora, setHora] = useState("");

  // só confere quando a pessoa pede: vai à internet, mas não baixa nada
  async function conferir() {
    setAba("repos"); setConferindo(true); setErro("");
    try {
      setRepos(await conferirRepos());
      setHora(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    } catch (e) { setErro(e.message || String(e)); }
    finally { setConferindo(false); }
  }

  const abas = [
    { id: "motores", nome: "Motores", ico: Cpu },
    { id: "repos", nome: "Repositórios dos estilos", ico: Database, conta: repos && repos.repos ? repos.repos.length : null },
  ];

  return (
    <div className="mt-tela">
      <header className="topo-tela">
        <div>
          <a href={hrefDe("/estilos")} className="mt-voltar"><ArrowLeft className="ico ico-p" />Estilos</a>
          <h1 className="titulo-cursivo">Motores</h1>
          <p className="subtitulo">Motores e atualização: os motores desenham cada estilo de animação. Veja o que mudou e decida o que entra.</p>
          <div className="fila mt-pago"><span className="selo">versão paga</span><span className="texto-p">Os motores de animação não vêm na versão grátis.</span></div>
        </div>
        <div className="bb-topo-acoes">
          <button type="button" className="bt bt-fantasma" disabled aria-disabled="true" title="Procurar projetos, blocos, ações, estilos, vozes, telas">
            <Search className="ico" />Procurar tudo<span className="mt-tecla">Ctrl K</span><span className="selo selo-breve">em breve</span>
          </button>
          <Reabrir estado={explica} />
          <button type="button" className="bt" onClick={conferir} disabled={conferindo} data-fn="es_repositorios"
            title="Confere na internet se os repositórios de onde os estilos vieram mudaram (só avisa, não baixa nada)">
            <RefreshCw className="ico" />{conferindo ? "Conferindo na internet…" : "Conferir atualizações"}
          </button>
          <MenuMais />
        </div>
      </header>

      <Explica estado={explica} cap="cap-estilos">
        mostra os motores de animação instalados, avisa quando um muda e deixa você aprovar ou manter a versão atual. Nada muda até você aplicar. Hoje ela já confere os repositórios dos estilos; a lista dos motores ainda vai chegar.
      </Explica>

      <Abas grupo="mt-aba" rotulo="O que atualizar" abas={abas} atual={aba} aoTrocar={setAba} />

      {aba === "motores" ? (
        <div role="tabpanel" aria-label="Motores">
          <section className="cartao mt-aviso" aria-label="Atualização dos motores">
            <span className="mt-aviso-ico"><RefreshCw className="ico" /></span>
            <div className="mt-aviso-texto">
              <p className="mt-aviso-titulo">As atualizações dos motores ainda não aparecem aqui</p>
              <p className="texto-p">Ainda não disponível: o MOTOR MORPH ainda não informa quais motores mudaram. Quando informar, cada um aparece aqui com o que mudou e o que precisa.</p>
            </div>
            <button type="button" className="bt" disabled aria-disabled="true"><Check className="ico" />Aprovar todas<span className="selo selo-breve">em breve</span></button>
          </section>

          <div className="vazio mt-vazio">
            <span className="vazio-ico"><Cpu className="ico" /></span>
            <h3>Nenhum motor para decidir</h3>
            <p>Em cada motor que mudar você vai escolher entre Aprovar e Manter a atual, e baixar o que faltar.</p>
            <div className="fila">
              <div className="segmentos seg-mini" role="group" aria-label="Decisão (em breve)">
                <button type="button" disabled aria-disabled="true">Aprovar</button>
                <button type="button" disabled aria-disabled="true">Manter a atual</button>
              </div>
              <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Download className="ico ico-p" />Baixar o que falta<span className="selo selo-breve">em breve</span></button>
            </div>
          </div>

          <div className="cartao compacto mt-aplicar">
            <div className="mt-aplicar-texto">
              <p><strong>Nenhuma</strong> aprovada</p>
              <p className="texto-p">O que faltar é baixado antes de aplicar. Os estilos que usam cada motor mudam juntos.</p>
            </div>
            <button type="button" className="bt bt-principal" disabled aria-disabled="true"><Check className="ico" />Aplicar as aprovadas<span className="selo selo-breve">em breve</span></button>
          </div>

          <section className="cartao mt-instalados" aria-label="Motores instalados">
            <div className="cartao-cab">
              <h2 className="titulo-secao">Instalados</h2>
              <span className="texto-p">ainda não disponível</span>
            </div>
            <p className="texto-p">A lista dos motores instalados, com a versão de cada um e o espaço no disco, ainda não vem do MOTOR MORPH. Os estilos que eles desenham você vê em <a href={hrefDe("/estilos")}>Estilos de animação</a>.</p>
          </section>
        </div>
      ) : (
        <div role="tabpanel" aria-label="Repositórios dos estilos">
          <Repos r={repos} erro={erro} conferindo={conferindo} hora={hora} aoConferir={conferir} />
        </div>
      )}
    </div>
  );
}

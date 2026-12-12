// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, useReducedMotionConfig } from "motion/react";
import { BookOpen, Download, Info, Lightbulb, MessageSquare, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { contar, desfazerRegra, filtrar, lerRegras, nomeEtapa, numero } from "./dados.js";
import Ensinar from "./Ensinar.jsx";
import Filtros from "./Filtros.jsx";
import Regra from "./Regra.jsx";
import "../../estilo/aprendeu.css";

const CHAVE_FAIXA = "motor_morph.faixa.aprendeu";
function faixaAberta() {
  try { return localStorage.getItem(CHAVE_FAIXA) !== "fechada"; } catch { return true; }
}

export default function Aprendeu({ query }) {
  const avisar = useAvisar();
  const mov = !useReducedMotionConfig();
  const campo = useRef(null);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [desfazendo, setDesfazendo] = useState("");
  const [ultima, setUltima] = useState(null);
  const [faixa, setFaixa] = useState(faixaAberta);
  const [etapa, setEtapa] = useState("todas");
  const [alcance, setAlcance] = useState("todas");
  const [busca, setBusca] = useState("");
  const projeto = (query && query.get("projeto")) || "";

  const recarregar = useCallback(async () => {
    setLendo(true);
    try { setDados(await lerRegras()); setErro(""); }
    catch (e) { setErro(e.message || String(e)); }
    finally { setLendo(false); }
  }, []);
  useEffect(() => { recarregar(); }, [recarregar]);

  const regras = useMemo(() => (dados && Array.isArray(dados.regras) ? dados.regras : []), [dados]);
  const contas = useMemo(() => contar(regras), [regras]);
  const vistas = useMemo(() => filtrar(regras, { etapa, alcance, busca }), [regras, etapa, alcance, busca]);
  const teto = dados && dados.teto;
  const uso = (dados && dados.uso) || {};

  function mostrarFaixa(sim) {
    setFaixa(sim);
    try { localStorage.setItem(CHAVE_FAIXA, sim ? "aberta" : "fechada"); } catch { /* sem armazenamento, só não lembra */ }
  }
  function focarCampo() {
    const el = campo.current;
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: mov ? "smooth" : "auto" });
    el.focus();
  }
  function limpar() { setEtapa("todas"); setAlcance("todas"); setBusca(""); }

  const desfazer = useCallback(async r => {
    setDesfazendo(r.id);
    try {
      const x = await desfazerRegra(r.id);
      setUltima({ regra: x.removida || r.regra, voltaram: x.voltaram || [] });
      avisar("Regra desfeita.");
      await recarregar();
      return true;
    } catch (e) {
      avisar(e.message || String(e), "erro");
      return false;
    } finally {
      setDesfazendo("");
    }
  }, [avisar, recarregar]);

  return (
    <div className="ap-tela">
      <header className="topo-tela">
        <div>
          <span className="rotulo">Ajustes</span>
          <h1 className="titulo-cursivo">O que a Motor MORPH aprendeu</h1>
          <p className="subtitulo">Regras que ela tirou das suas conversas, por etapa. Todas as que aparecem aqui já valem onde você escolheu.</p>
          <p className="ap-titulo-breve em-breve" aria-disabled="true" data-fn="motor_morph_aprendeu">
            Editar, ligar e desligar cada regra <span className="selo selo-breve">em breve</span>
          </p>
        </div>
        <div className="fila ap-topo-acoes">
          {!faixa && (
            <button type="button" className="bt bt-icone" onClick={() => mostrarFaixa(true)} aria-label="O que esta tela faz" title="O que esta tela faz">
              <Info className="ico" aria-hidden="true" />
            </button>
          )}
          <button type="button" className="bt" onClick={focarCampo}><MessageSquare className="ico" aria-hidden="true" />Ensinar uma regra</button>
          <button type="button" className="bt bt-principal em-breve" disabled aria-disabled="true" data-fn="motor_morph_aprendeu">
            <Download className="ico" aria-hidden="true" />Importar regras ensinadas nos chats <span className="selo selo-breve">em breve</span>
          </button>
        </div>
      </header>

      <nav className="abas ap-abas" aria-label="Seções dos ajustes">
        <a className="aba" href={hrefDe("/ajustes")}>Geral</a>
        <a className="aba" href={hrefDe("/voz")}>Vozes</a>
        <a className="aba" href={hrefDe("/conexoes")}>Conexões e chaves</a>
        <a className="aba" href={hrefDe("/inteligencia")}>Inteligência</a>
        <a className="aba ativo" href={hrefDe("/aprendeu")} aria-current="page">O que a Motor MORPH aprendeu</a>
      </nav>

      {faixa && (
        <div className="cartao compacto ap-faixa">
          <Info className="ico" aria-hidden="true" />
          <p><strong>O que esta tela faz:</strong> junta tudo o que a Motor MORPH aprendeu com você. Quando você comenta na conversa de um vídeo, ela avisa “Aprendi e já vale”. Aqui você vê cada regra, de onde ela veio e onde vale, ensina uma nova ou desfaz.</p>
          <div className="fila">
            <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=cap-comecar")}>
              <BookOpen className="ico ico-p" aria-hidden="true" />Ver no guia
            </a>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => mostrarFaixa(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação">
              <X className="ico ico-p" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <Ensinar projeto={projeto} campoRef={campo} aoMudou={recarregar} mov={mov} />

      <section className="cartao compacto ap-licoes em-breve" aria-disabled="true" aria-label="Lições deste vídeo" data-fn="auto_licoes_da_producao">
        <div className="ap-licoes-cab">
          <span className="ap-licoes-ico"><Lightbulb className="ico" aria-hidden="true" /></span>
          <span className="ap-licoes-titulo">
            <strong>Lições deste vídeo</strong>
            <span className="texto-p">No fim de cada vídeo, a Motor MORPH vai olhar o que você trocou, refez ou reprovou e propor regras novas. Ainda não disponível.</span>
          </span>
          <span className="selo selo-breve">em breve</span>
        </div>
      </section>

      {erro && (
        <div className="cartao compacto ap-erro" role="alert">
          <p>Não consegui ler o que a Motor MORPH aprendeu: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregar} disabled={lendo}>{lendo ? "Lendo…" : "Tentar de novo"}</button>
        </div>
      )}

      {!dados && !erro && <p className="texto-p" role="status">Lendo o que a Motor MORPH aprendeu…</p>}

      {dados && (
        <>
          <Filtros etapa={etapa} setEtapa={setEtapa} alcance={alcance} setAlcance={setAlcance}
            busca={busca} setBusca={setBusca} contas={contas} mov={mov} />

          <p className="ap-resumo" role="status">
            <span className="ponto" />
            <strong>{numero(regras.length)}</strong> {regras.length === 1 ? "regra valendo" : "regras valendo"}
            {etapa !== "todas" && teto ? (
              <><span className="ap-sep">·</span>{nomeEtapa(etapa)} usa <strong>{numero(uso[etapa])}</strong> de {numero(teto)} caracteres (passou disso, eu junto as regras)</>
            ) : null}
            {vistas.length !== regras.length && <><span className="ap-sep">·</span>mostrando {numero(vistas.length)}</>}
            <span className="ap-sep">·</span>regra que vira guia da etapa: ainda não disponível
          </p>

          {ultima && (
            <div className="cartao compacto ap-desfeita-aviso" role="status">
              <p>Regra desfeita: “{ultima.regra}”.{ultima.voltaram.length > 0 && <> Voltou a valer: {ultima.voltaram.join(" · ")}.</>}</p>
              <button type="button" className="bt bt-fantasma bt-pequeno em-breve" disabled aria-disabled="true">
                Trazer de volta <span className="selo selo-breve">em breve</span>
              </button>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => setUltima(null)} aria-label="Fechar o aviso" title="Fechar o aviso">
                <X className="ico ico-p" aria-hidden="true" />
              </button>
            </div>
          )}

          {regras.length === 0 ? (
            <div className="vazio">
              <div className="vazio-ico"><Lightbulb className="ico" aria-hidden="true" /></div>
              <h3>A Motor MORPH ainda não aprendeu nada</h3>
              <p>Escreva um gosto seu no campo “Ensinar uma regra” ou comente na conversa de um vídeo. Quando virar regra, ela aparece aqui.</p>
              <button type="button" className="bt bt-pequeno" onClick={focarCampo}>Ensinar uma regra</button>
            </div>
          ) : vistas.length === 0 ? (
            <div className="vazio">
              <div className="vazio-ico"><Lightbulb className="ico" aria-hidden="true" /></div>
              <h3>Nenhuma regra aqui</h3>
              <p>Nenhuma regra combina com estes filtros. Limpe os filtros para ver todas.</p>
              <button type="button" className="bt bt-pequeno" onClick={limpar}>Ver todas</button>
            </div>
          ) : (
            <section className="ap-regras" aria-label="Regras aprendidas">
              <AnimatePresence>
                {vistas.map((r, i) => (
                  <Regra key={r.id} r={r} i={i} ocupado={desfazendo === r.id} aoDesfazer={desfazer} mov={mov} />
                ))}
              </AnimatePresence>
            </section>
          )}

          <p className="ap-dica">
            <Info className="ico ico-p" aria-hidden="true" />
            Desfazer tira a regra de vez; se ela tinha trocado regras antigas, as antigas voltam a valer. Regras de voz ficam guardadas, mas a etapa de voz ainda não consulta uma IA.
          </p>
        </>
      )}
    </div>
  );
}

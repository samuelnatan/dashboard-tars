// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUpDown, CircleHelp, Download, Mic, Plus, Sparkles, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Abas from "./Abas.jsx";
import FaixaExplica, { useFaixa } from "./FaixaExplica.jsx";
import CartaoVoz from "./CartaoVoz.jsx";
import FiltrosVozes from "./FiltrosVozes.jsx";
import MeusArquivos from "./MeusArquivos.jsx";
import NovaVoz from "./NovaVoz.jsx";
import VitrinePro from "./VitrinePro.jsx";
import ImportarVozes from "./ImportarVozes.jsx";
import { amostra, fmt, nomeIdioma, useMovimento, useTocador, useVoz, vozDoServidor } from "./comum.js";
import { esperar, favoritar, gerar, lerBiblioteca, montarLista, removerVoz, urlJob } from "./dadosBiblioteca.js";
import "../../estilo/vozes-biblioteca.css";

const PASSO = 60;
const chave = voz => (voz.catalogo ? "c:" : "b:") + voz.id;

export default function Biblioteca({ query, ir, favoritas = false }) {
  const avisar = useAvisar();
  const erroAviso = useCallback(e => avisar(e && e.message ? e.message : String(e), "erro"), [avisar]);
  const { v, mudar } = useVoz();
  const som = useTocador(erroAviso);
  const m = useMovimento();
  const faixa = useFaixa("motor_morph_faixa_vozes");
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState(() => (query && query.get("aba") === "arquivos" ? "arquivos" : "todas"));
  const [F, setF] = useState({});
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("");
  const [quantos, setQuantos] = useState(PASSO);
  const [janela, setJanela] = useState(null);
  const [ocupado, setOcupado] = useState({});
  const vQuery = query ? query.get("v") : null;

  const carregar = useCallback(async () => {
    try { const r = await lerBiblioteca(); setD(r); setErro(""); return r; }
    catch (e) { setErro(e.message || String(e)); return null; }
  }, []);
  // ?v=<id> escolhe a voz ao abrir, como na tela atual
  useEffect(() => {
    carregar().then(r => { const x = r && vQuery && r.vozes.find(z => z.id === vQuery); if (x) mudar("voz", vozDoServidor(x)); });
  }, [carregar, mudar, vQuery]);

  const ef = favoritas ? "favoritas" : filtro;
  const res = useMemo(() => (d && ef !== "arquivos" ? montarLista(d, ef, F, busca, ordem) : null), [d, ef, F, busca, ordem]);
  useEffect(() => { setQuantos(PASSO); }, [ef, F, busca, ordem]);
  const temFiltro = !!(F.idioma || F.genero || F.grupo || busca);
  const limpar = () => { setF({}); setBusca(""); };
  const marca = (id, k) => setOcupado(o => { const n = { ...o }; if (k) n[id] = k; else delete n[id]; return n; });

  const aoFav = async voz => {
    marca(voz.id, "fav");
    try { const r = await favoritar(voz.id, !d.favs.includes(voz.id)); setD(x => ({ ...x, favs: r.ids || x.favs })); }
    catch (e) { erroAviso(e); } finally { marca(voz.id, ""); }
  };
  const aoEscolher = voz => {
    const nova = voz.catalogo ? { origem: "catalogo", id: voz.id, nome: voz.name, idioma: "" } : vozDoServidor(voz);
    mudar("voz", nova);
    mudar("modo", "clone");
    avisar(`Voz escolhida: ${nova.nome}`);
  };
  const aoRemover = async voz => {
    marca(voz.id, "tirar");
    try {
      await removerVoz(voz.id);
      if (v.voz && v.voz.id === voz.id) mudar("voz", null);
      avisar("Voz removida.");
      await carregar();
    } catch (e) { erroAviso(e); } finally { marca(voz.id, ""); }
  };
  const aoTestar = async voz => {
    marca(voz.id, "teste");
    try {
      const r = await gerar({ modo: "clone", origem: "biblioteca", voz_id: voz.id, texto: "Oi, eu sou a Motor MORPH! Esta é a minha voz.", idioma: v.idioma || "pt", ajustes: v.ajustes, pausas: null });
      avisar("Gerando o teste na placa de vídeo…");
      await esperar(r.id);
      som.tocar("teste:" + r.id, urlJob(r.id));
    } catch (e) { erroAviso(e); } finally { marca(voz.id, ""); }
  };
  const aoSalva = voz => { mudar("voz", voz); setJanela(null); avisar(`"${voz.nome}" salva na biblioteca.`); carregar(); };
  const aoArquivos = () => { setJanela(null); if (favoritas) ir("/voz/biblioteca?aba=arquivos"); else setFiltro("arquivos"); };

  const nm = d ? d.vozes.filter(x => x.grupo === "minha" || x.grupo === "pacote").length : 0;

  function Vazio() {
    if (ef === "favoritas" && !temFiltro) return <div className="vazio"><h3>Nenhuma favorita ainda.</h3><p>Marque com ☆ na biblioteca as vozes que você mais usa.</p></div>;
    const limparBt = temFiltro && <button type="button" className="bt bt-pequeno" onClick={limpar}>Limpar filtros</button>;
    return (
      <div className="vazio">
        <h3>Nenhuma voz com esses filtros.</h3>
        {limparBt || <p>Importe uma pasta de áudios, solte um pacote .zip ou clone uma voz.</p>}
      </div>
    );
  }

  const mostra = res ? res.todas.slice(0, quantos) : [];
  return (
    <div className="vb">
      <header className="topo-tela">
        <div>
          <h1 className="titulo-cursivo">Vozes</h1>
          <p className="subtitulo">A biblioteca de vozes, criar e clonar, testar, gerar narração e os ajustes do motor. O OmniVoice roda dentro do MOTOR MORPH, na sua placa de vídeo; a voz de cada vídeo é escolhida no projeto, a partir desta biblioteca.</p>
          <p className={v.voz ? "vb-escolhida" : "vb-escolhida vazia"} role="status" data-fn="vz_voz_escolhida">
            <span className="ponto" aria-hidden="true" />
            <span>{v.voz ? <>Voz escolhida: <strong>{v.voz.nome}</strong>{v.voz.idioma ? ` · ${nomeIdioma(v.voz.idioma)}` : ""}</> : "Escolha uma voz na Biblioteca primeiro."}</span>
            {v.voz && <a href={hrefDe("/voz")}>Narrar com esta voz<ArrowRight className="ico ico-p" aria-hidden="true" /></a>}
          </p>
        </div>
        <div className="vb-topo-acoes">
          <button type="button" className="bt bt-fantasma bt-icone" aria-label="O que esta tela faz" title="O que esta tela faz" aria-expanded={faixa.aberta} onClick={() => faixa.mudar(!faixa.aberta)}><CircleHelp className="ico" /></button>
          <button type="button" className="bt" onClick={() => setJanela({ tipo: "importar" })} data-fn="vz_importar_zip"><Download className="ico" aria-hidden="true" />Importar pacote de vozes</button>
          <button type="button" className="bt" onClick={() => setJanela({ tipo: "descrever" })} data-fn="vz_criar_descricao"><Sparkles className="ico" aria-hidden="true" />Criar por descrição</button>
          <button type="button" className="bt bt-principal" onClick={() => setJanela({ tipo: "clonar" })} title="Use só a sua voz ou uma voz com permissão" data-fn="vz_clonar"><Mic className="ico" aria-hidden="true" />Clonar voz</button>
        </div>
      </header>

      <Abas ativa={favoritas ? "favoritas" : "biblioteca"} />
      <FaixaExplica faixa={faixa}>aqui você ouve e escolhe quem narra, guarda as favoritas, clona a sua voz ou cria uma voz por descrição.</FaixaExplica>

      {erro && (
        <div className="vb-alerta" role="alert">
          <span>Não deu para carregar as vozes: {erro}</span>
          <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {!d && !erro && <p className="texto-p" role="status">Carregando as vozes…</p>}

      {d && !favoritas && (
        <div className="segmentos seg-pilula vb-seg" role="group" aria-label="Mostrar">
          {[["todas", `Todas · ${fmt(d.vozes.length)}`], ["minhas", `Minhas vozes · ${fmt(nm)}`], ["catalogo", `Catálogo · ${fmt(d.catalogo.length)}`], ["arquivos", "Meus arquivos"]].map(([k, t]) => (
            <button key={k} type="button" className={filtro === k ? "ativo" : ""} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {filtro === k && <motion.span layoutId="vb-filtro" className="pilula" transition={m.pilula} aria-hidden="true" />}
              <span className="seg-texto">{t}</span>
            </button>
          ))}
        </div>
      )}

      {d && !favoritas && filtro === "todas" && (
        <section className="cartao vb-parecidas" aria-label="Vozes parecidas com uma referência">
          <div className="vb-parecidas-cab">
            <div className="vb-ref-texto">
              <span className="rotulo">Canal de referência</span>
              <h2 className="titulo-secao">Vozes parecidas com a referência <span className="selo selo-breve">em breve</span></h2>
              <p className="texto-p">Comparar tom, timbre e ritmo de uma narração com as vozes prontas da biblioteca, sem clonar. Ainda não disponível.</p>
            </div>
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">Escolher a referência</button>
          </div>
        </section>
      )}

      {d && ef === "arquivos" && (
        <MeusArquivos som={som} m={m} aoUsar={a => setJanela({ tipo: "clonar", ref: { id: a.id, nome_original: `áudio de ${a.quando}`, duracao_s: a.duracao_s } })} />
      )}

      {res && (
        <>
          <FiltrosVozes res={res} F={F} setF={setF} busca={busca} setBusca={setBusca} m={m} />
          <section className="pilha" aria-label="Biblioteca de vozes">
            <div className="vb-res-cab">
              <div>
                <h2 className="titulo-secao">{ef === "favoritas" ? `${fmt(d.favs.length)} ${d.favs.length === 1 ? "favorita" : "favoritas"}` : `${fmt(res.todas.length)} ${res.todas.length === 1 ? "voz" : "vozes"}`}</h2>
                <span className="texto-p">{ef === "favoritas" ? "Marque com ☆ na biblioteca" : "na biblioteca do MOTOR MORPH"}</span>
              </div>
              <div className="fila">
                {temFiltro && <button type="button" className="bt bt-fantasma bt-pequeno" onClick={limpar} data-fn="vz_biblioteca"><X className="ico ico-p" aria-hidden="true" />Limpar filtros</button>}
                <button type="button" className={F.grupo === "premium" ? "chip ativo" : "chip"} aria-pressed={F.grupo === "premium"} onClick={() => setF(f => ({ ...f, grupo: f.grupo === "premium" ? "" : "premium" }))} data-fn="vz_premium">
                  <Sparkles className="ico" aria-hidden="true" />Premium
                </button>
                <button type="button" className="chip" onClick={() => setOrdem(o => (o ? "" : "nome"))} aria-label={`Ordenar: ${ordem ? "Nome (A–Z)" : "como vieram"}. Clique para trocar`}>
                  <ArrowUpDown className="ico" aria-hidden="true" />Ordenar: <strong>{ordem ? "Nome (A–Z)" : "Como vieram"}</strong>
                </button>
              </div>
            </div>

            {mostra.length > 0 ? (
              <div className="vb-grade" data-fn="vz_biblioteca">
                {mostra.map((voz, i) => (
                  <CartaoVoz key={chave(voz)} voz={voz} i={i} entra={m.entra(i % PASSO)} fav={d.favs.includes(voz.id)} escolhida={!!v.voz && v.voz.id === voz.id}
                    tocando={som.chave === chave(voz)} ocupado={ocupado[voz.id]}
                    aoOuvir={() => som.tocar(chave(voz), amostra({ id: voz.id, origem: voz.catalogo ? "catalogo" : "biblioteca" }))}
                    aoFav={() => aoFav(voz)} aoEscolher={() => aoEscolher(voz)} aoTestar={() => aoTestar(voz)} aoRemover={() => aoRemover(voz)} />
                ))}
              </div>
            ) : <Vazio />}

            {res.todas.length > 0 && (
              <div className="vb-mais-vozes">
                {res.todas.length > quantos && <button type="button" className="bt" onClick={() => setQuantos(q => q + PASSO)}><Plus className="ico" aria-hidden="true" />Mostrar mais vozes</button>}
                <span className="texto-p" role="status">Mostrando {fmt(mostra.length)} de {fmt(res.todas.length)} {res.todas.length === 1 ? "voz" : "vozes"}</span>
              </div>
            )}
          </section>
        </>
      )}

      {d && !favoritas && ef !== "arquivos" && d.vitrine.total > 0 && <VitrinePro vitrine={d.vitrine} />}

      {d && (
        <p className="texto-p">
          {fmt(d.vozes.length)} vozes na biblioteca do MOTOR MORPH. Nada entra sem você ver a lista e confirmar.{" "}
          <button type="button" className="vb-lnk" onClick={() => setJanela({ tipo: "importar" })} data-fn="vz_importar_banco">Importar de uma pasta…</button> ·{" "}
          <button type="button" className="vb-lnk" onClick={() => setJanela({ tipo: "importar" })} data-fn="vz_importar_zip">Importar pacote .zip…</button>
        </p>
      )}

      <AnimatePresence>
        {janela && (janela.tipo === "importar"
          ? <ImportarVozes key="importar" aoFechar={() => setJanela(null)} aoImportado={carregar} avisar={avisar} erroAviso={erroAviso} />
          : <NovaVoz key="nova" modoInicial={janela.tipo} refInicial={janela.ref} v={v} mudar={mudar} som={som} aoFechar={() => setJanela(null)}
              aoSalva={aoSalva} aoArquivos={aoArquivos} avisar={avisar} erroAviso={erroAviso} />)}
      </AnimatePresence>
    </div>
  );
}

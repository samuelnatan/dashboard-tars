// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownWideNarrow, AudioWaveform, FolderOpen, Headphones, Music, Plus, Search, Star, Upload, Wind } from "lucide-react";
import "../../estilo/bibliotecas.css";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { lerMusicas, lerSons, montar, textoBusca } from "./dados.js";
import { useTocador } from "./useTocador.js";
import Abas from "./Abas.jsx";
import Explica, { Reabrir, useExplica } from "./Explica.jsx";
import ListaSons from "./ListaSons.jsx";
import Player from "./Player.jsx";
import JanelaSom from "./JanelaSom.jsx";
import JanelaUsar from "./JanelaUsar.jsx";

const NOME_ABA = { efeitos: "efeitos", musicas: "das suas músicas", seus: "sons seus" };

export default function Sons({ config }) {
  const avisar = useAvisar();
  const t = useTocador(avisar);
  const explica = useExplica("motor_morph.explica.sons");
  const [base, setBase] = useState(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState("efeitos");
  const [clima, setClima] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(null);
  const [janela, setJanela] = useState(null);

  // a lista de músicas falhar não impede de ver os efeitos (igual à tela atual)
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [s, m] = await Promise.all([lerSons(), lerMusicas().catch(() => [])]);
      setBase(montar(s, m));
    } catch (e) { setErro(e.message || String(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const itens = useMemo(() => (base ? base[aba] || [] : []), [base, aba]);
  const climas = useMemo(() => [...new Set(itens.map(i => i.clima).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [itens]);
  const q = busca.trim().toLowerCase();
  const vis = itens.filter(i => (!clima || i.clima === clima) && (!q || textoBusca(i).includes(q)));
  const pos = t.atual ? vis.findIndex(i => i.chave === t.atual.chave) : -1;

  const cfg = config || {};
  const pasta = cfg.dados ? cfg.dados.pasta_musicas || "" : null;

  const trocarAba = id => { setAba(id); setClima(""); setAberto(null); };
  const limpar = () => { setBusca(""); setClima(""); };
  const anterior = () => { if (t.tempo > 3 || pos <= 0) t.buscar(0); else t.tocar(vis[pos - 1]); };
  const proximo = () => { if (pos >= 0 && vis[pos + 1]) t.tocar(vis[pos + 1]); };
  const usar = it => setJanela({ tipo: "usar", arquivo: it.arquivo });

  const abas = [
    { id: "biblioteca", nome: "Músicas", ico: Music, breve: true },
    { id: "efeitos", nome: "Efeitos", ico: AudioWaveform, conta: base ? base.efeitos.length : null },
    { id: "ambientes", nome: "Ambientes", ico: Wind, breve: true },
    { id: "musicas", nome: "Suas músicas", ico: FolderOpen, conta: base ? base.musicas.length : null },
    { id: "seus", nome: "Sons seus", ico: Upload, conta: base ? base.seus.length : null },
  ];

  return (
    <div className="sn-tela">
      <header className="topo-tela">
        <div>
          <nav className="bb-migalha" aria-label="Caminho">
            <a href={hrefDe("/estilos")}>Estilos</a><span aria-hidden="true">›</span>
            <a href={hrefDe("/bibliotecas")}>Bibliotecas</a><span aria-hidden="true">›</span>
            <span>Biblioteca de sons</span>
          </nav>
          <h1 className="titulo-cursivo">Sons</h1>
          <p className="subtitulo">Os efeitos sonoros que a Motor MORPH cria na placa de vídeo e coloca por cena. “Barulhinho, não toda hora.” Aqui também ficam as suas músicas e os sons seus; nos sons seus, confira a licença.</p>
        </div>
        <div className="bb-topo-acoes">
          <Reabrir estado={explica} />
          <button type="button" className="bt" disabled aria-disabled="true" title="Ouvir todas as faixas da aba aberta, uma depois da outra" data-fn="so_musicas_ouvir_todas">
            <Headphones className="ico" />Ouvir todas<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt bt-principal" onClick={() => setJanela({ tipo: "som" })} data-fn="so_adicionar">
            <Plus className="ico" />Adicionar um som seu
          </button>
        </div>
      </header>

      <Explica estado={explica} cap="cap-sons">
        é a biblioteca de sons do MOTOR MORPH. Ouça os efeitos que a Motor MORPH cria, as suas músicas e os sons que você adicionou. A 1ª vez que você ouve um efeito, ele é criado na placa de vídeo e fica guardado.
      </Explica>

      <Abas grupo="sn-aba" rotulo="Tipo de som" abas={abas} atual={aba} aoTrocar={trocarAba} />

      <div className="sn-ferramentas">
        {climas.length > 0 ? (
          <div className="chips sn-chips" role="group" aria-label="Filtrar por clima">
            {["", ...climas].map(c => {
              const sim = clima === c;
              return (
                <button key={c || "todos"} type="button" className={sim ? "chip ativo" : "chip"} aria-pressed={sim} onClick={() => setClima(c)}>
                  {sim && <motion.span layoutId="sn-clima" className="sn-chip-pilula" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="sn-chip-texto">{c || "Todos os climas"}</span>
                </button>
              );
            })}
          </div>
        ) : <span className="sn-esp" />}
        <label className="sn-busca">
          <Search className="ico ico-p" />
          <input type="search" className="campo" placeholder="Buscar som…" aria-label="Buscar som" value={busca} onChange={ev => setBusca(ev.target.value)} />
        </label>
        <button type="button" className="chip" disabled aria-disabled="true"><Star className="ico" />Favoritos<span className="selo selo-breve">em breve</span></button>
        <button type="button" className="chip" disabled aria-disabled="true"><ArrowDownWideNarrow className="ico" />Mais usados<span className="selo selo-breve">em breve</span></button>
      </div>

      {!base ? (
        erro ? (
          <div className="bb-erro" role="alert"><span>Não deu para abrir a biblioteca de sons: {erro}</span>
            <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button></div>
        ) : <p className="bb-carregando" role="status">Carregando a biblioteca de sons…</p>
      ) : (
        <ListaSons aba={aba} itens={vis} total={itens.length} nome={NOME_ABA[aba]} filtrando={!!(q || clima)} aoLimpar={limpar}
          t={t} aberto={aberto} aoAbrir={c => setAberto(a => (a === c ? null : c))} aoUsar={usar} aoAdicionar={() => setJanela({ tipo: "som" })}
          pasta={pasta} pastaErro={cfg.erro} aoLerPasta={cfg.recarregar} />
      )}

      <Player t={t} temAnterior={pos > 0} temProximo={pos >= 0 && pos < vis.length - 1} aoAnterior={anterior} aoProximo={proximo} aoUsar={usar} />

      <AnimatePresence>
        {janela && janela.tipo === "som" && (
          <JanelaSom key="som" aoFechar={() => setJanela(null)} aoEnviado={() => { setJanela(null); trocarAba("seus"); carregar(); }} />
        )}
        {janela && janela.tipo === "usar" && (
          <JanelaUsar key="usar" arquivo={janela.arquivo} aoFechar={() => setJanela(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import { U } from "../../projeto.js";
import "../../estilo/projetos.css";
import Topo from "./Topo.jsx";
import Pastas from "./Pastas.jsx";
import Filtros from "./Filtros.jsx";
import Lista from "./Lista.jsx";
import EmProducao from "./EmProducao.jsx";
import Resumo from "./Resumo.jsx";
import JanelaNome from "./JanelaNome.jsx";
import JanelaMover from "./JanelaMover.jsx";
import JanelaExcluir from "./JanelaExcluir.jsx";
import JanelaApagarPasta from "./JanelaApagarPasta.jsx";
import JanelaConfirmar from "./JanelaConfirmar.jsx";
import * as D from "./dados.js";

// Vídeos: pastas e projetos (/projetos); com ?resumo=<id> mostra o resumo de um projeto
export default function Projetos({ query, fila, ir }) {
  const avisar = useAvisar();
  const resumo = query.get("resumo");
  const [pastas, setPastas] = useState(null);
  const [erroPastas, setErroPastas] = useState("");
  const [filtro, setFiltro] = useState(() => ({ texto: "", estado: "", formato: "", pasta: query.get("pasta") || "", arquivados: false }));
  const [janela, setJanela] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [arquivados, setArquivados] = useState([]);

  const lerP = useCallback(async () => {
    try { setPastas(await D.lerPastas()); setErroPastas(""); } catch (e) { setErroPastas(e.message || String(e)); }
  }, []);
  useEffect(() => { lerP(); }, [lerP]);
  // sem a lista completa, a visão Arquivados só fica vazia: o resto da tela não depende dela
  const lerArq = useCallback(() => D.lerArquivados().then(setArquivados).catch(() => {}), []);
  useEffect(() => { lerArq(); }, [lerArq]);

  const dados = fila.dados;
  // a fila e os arquivados chegam em leituras separadas: um vídeo recém-desarquivado não pode aparecer duas vezes (chave repetida)
  const projetos = useMemo(() => { const ps = (dados && dados.projetos) || []; return D.ordenar([...ps, ...arquivados.filter(a => !ps.some(x => x.nome === a.nome))]); }, [dados, arquivados]);
  const lista = useMemo(() => D.filtrar(projetos, filtro, pastas || []), [projetos, filtro, pastas]);
  const mudar = c => setFiltro(f => ({ ...f, ...c }));
  const fechar = () => setJanela(null);
  const depois = async msg => { avisar(msg); await Promise.all([fila.recarregar(), lerP(), lerArq()]); };
  // um pedido por vez: os botões ficam desligados até a resposta
  const rodar = async (fn, msg) => {
    if (ocupado) return;
    setOcupado(true);
    try { await fn(); await depois(msg); } catch (e) { avisar(e.message || String(e), "erro"); } finally { setOcupado(false); }
  };

  const acoes = {
    renomear: p => setJanela({ tipo: "renomear", p }),
    mover: p => setJanela({ tipo: "mover", p }),
    excluir: p => setJanela({ tipo: "excluir", p }),
    fechar: p => setJanela({ tipo: "fechar", p }),
    limpar: p => setJanela({ tipo: "limpar", p }),
    resumo: p => ir("/projetos?resumo=" + U(p.nome)),
    arquivar: p => rodar(() => D.arquivarVideo(p.nome, !p.arquivado),
      p.arquivado ? "Vídeo desarquivado: voltou para a lista." : "Vídeo arquivado: ele fica em Arquivados, lá em cima."),
    duplicar: p => rodar(() => D.duplicarVideo(p.nome), "Configurações duplicadas: a cópia já está na lista."),
    cancelar: p => D.cancelarVideo(p.nome)
      .then(r => depois(r && r.ok ? "Produção cancelada: o vídeo parou e pode ser retomado depois." : "Ele já tinha parado."))
      .catch(e => avisar(e.message || String(e), "erro")),
    ocupado,
  };

  const soltar = async (id, nome) => {
    const p = projetos.find(x => x.nome === id);
    if (p && p.estado === "rodando") return avisar("Produzindo agora: espere terminar para mudar a pasta.", "erro");
    try { await D.porNaPasta(id, nome); await depois(`Na pasta “${nome}”.`); } catch (e) { avisar(e.message || String(e), "erro"); }
  };

  if (resumo) return (
    <div className="tela-projetos">
      <Resumo id={resumo} item={projetos.find(x => x.nome === resumo)} aoDuplicar={() => acoes.duplicar({ nome: resumo })} ocupado={ocupado} />
    </div>
  );

  let jan = null;
  if (janela) {
    const { tipo, p, nome, modo } = janela;
    const k = tipo + ":" + ((p && p.nome) || nome || "");
    if (tipo === "nova") jan = (
      <JanelaNome key={k} titulo="Nova pasta" rotulo="Nome da pasta" botao="Criar a pasta" aoFechar={fechar}
        aoSalvar={async v => { await D.criarPasta(v); fechar(); await depois("Pasta criada."); }} />
    );
    else if (tipo === "renomearPasta") jan = (
      <JanelaNome key={k} titulo="Renomear a pasta" rotulo="Novo nome" inicial={nome} aoFechar={fechar}
        aoSalvar={async v => { await D.renomearPasta(nome, v); fechar(); if (filtro.pasta === nome) mudar({ pasta: v }); await depois("Pasta renomeada."); }} />
    );
    else if (tipo === "apagarPasta") jan = (
      <JanelaApagarPasta key={k} nome={nome} modo={modo} aoFechar={fechar}
        aoSalvar={async texto => {
          const r = modo === "tudo" ? await D.apagarPastaTudo(nome, texto) : await D.apagarPasta(nome);
          fechar();
          if (filtro.pasta === nome) mudar({ pasta: "" });
          await depois(modo === "tudo" ? `Pasta apagada; ${(r && r.apagados) || 0} vídeo(s) na Lixeira.` : "Pasta apagada; os vídeos ficaram.");
        }} />
    );
    else if (tipo === "renomear") jan = (
      <JanelaNome key={k} titulo="Renomear o vídeo" rotulo="Novo nome" inicial={p.titulo} aoFechar={fechar}
        aoSalvar={async v => { await D.renomearVideo(p.nome, v); fechar(); await depois("Vídeo renomeado."); }} />
    );
    else if (tipo === "mover") jan = (
      <JanelaMover key={k} p={p} pastas={pastas || []} aoFechar={fechar}
        aoSalvar={async v => { await D.porNaPasta(p.nome, v); fechar(); await depois(v ? `Na pasta “${v}”.` : "Tirado da pasta."); }} />
    );
    else if (tipo === "excluir") jan = (
      <JanelaExcluir key={k} p={p} aoFechar={fechar}
        aoSalvar={async texto => { await D.excluirVideo(p.nome, texto); fechar(); await depois("Projeto na Lixeira."); }} />
    );
    else if (tipo === "fechar") jan = (
      <JanelaConfirmar key={k} titulo={`Aprovar e fechar “${p.titulo}”?`} botao="Aprovado, fechar" aoFechar={fechar}
        aoSalvar={async () => { const r = await D.fecharProjeto(p.nome); fechar(); await depois(`Projeto fechado: ${D.gb(r && r.liberado_gb)} GB liberados.`); }}>
        <p className="texto-2">Fica só a <strong>exportação completa</strong>: vídeo final, legendas, miniatura, créditos e roteiro. A voz, a mídia baixada, o render e as versões antigas são <strong>apagados de vez</strong> para liberar o disco (não passam pela Lixeira).</p>
        <p className="texto-2">Depois disso, corrigir este vídeo é produzir de novo.</p>
      </JanelaConfirmar>
    );
    else if (tipo === "limpar") jan = (
      <JanelaConfirmar key={k} titulo={`Limpar o render de “${p.titulo}”?`} botao="Limpar render" aoFechar={fechar}
        aoSalvar={async () => { const r = await D.limparRender(p.nome); fechar(); await depois(`Render limpo: ${D.gb(r && r.liberado_gb)} GB liberados.`); }}>
        <p className="texto-2">Apaga <strong>de vez</strong> o render e a montagem (as cenas gravadas). O vídeo final, a voz, a mídia baixada e o roteiro <strong>ficam</strong>.</p>
        <p className="texto-2">Corrigir um bloco depois disso grava as cenas dele de novo.</p>
      </JanelaConfirmar>
    );
  }

  return (
    <div className="tela-projetos">
      <Topo total={projetos.length} nFila={D.contaFila(dados)} aoNovaPasta={() => setJanela({ tipo: "nova" })}
        arquivados={filtro.arquivados} nArq={projetos.filter(p => p.arquivado).length} aoArquivados={() => mudar({ arquivados: !filtro.arquivados })} />
      {fila.erro && !dados ? (
        <div className="pj-erro" role="alert">
          <p>Não deu para carregar os vídeos: {fila.erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={fila.recarregar}>Tentar de novo</button>
        </div>
      ) : !dados ? (
        <p className="texto-p" role="status">Carregando os vídeos…</p>
      ) : (
        <>
          {fila.erro && <p className="texto-p pj-aviso" role="alert">Não deu para atualizar a lista agora: {fila.erro}</p>}
          <EmProducao projetos={projetos} aoCancelar={acoes.cancelar} />
          <Pastas pastas={pastas} erro={erroPastas} projetos={projetos} filtroPasta={filtro.pasta} aoTentar={lerP}
            aoFiltro={n => mudar({ pasta: filtro.pasta === n ? "" : n })}
            aoRenomear={n => setJanela({ tipo: "renomearPasta", nome: n })}
            aoApagar={(n, modo) => setJanela({ tipo: "apagarPasta", nome: n, modo })}
            aoSoltar={soltar} aoNova={() => setJanela({ tipo: "nova" })} />
          <Filtros filtro={filtro} pastas={pastas} aoMudar={mudar} />
          {filtro.arquivados && <p className="texto-p pj-arq-nota" role="status">{projetos.some(p => p.arquivado) ? "Mostrando só os vídeos arquivados. Para trazer um de volta, use Desarquivar no ⋯ dele." : "Nenhum vídeo arquivado. Para guardar um aqui, use Arquivar no ⋯ dele."}</p>}
          <Lista todos={projetos} lista={lista} pastas={pastas} acoes={acoes}
            aoLimpar={() => mudar({ texto: "", estado: "", formato: "", pasta: "", arquivados: false })} />
        </>
      )}
      <AnimatePresence>{jan}</AnimatePresence>
    </div>
  );
}

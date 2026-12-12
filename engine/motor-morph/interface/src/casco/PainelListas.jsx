// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Castle, Coffee, Copy, ExternalLink, Eye, Film, Folder, FolderInput, Globe, Layers, Plug, Plus, Search, Sparkles, Trash2, Video, X } from "lucide-react";
import { api } from "../api.js";
import { hrefDe, SO_NOVA } from "../rota.js";
import { DoisToques } from "../telas/fila/comuns.jsx";
import { cancelarProducao } from "../telas/fila/dados.js";
import { useAvisar } from "./avisos.jsx";

const PERGUNTA = "Cancelar a produção deste vídeo agora? A etapa em andamento para e pode ser retomada depois.";

const CURVA = [0.2, 0.7, 0.2, 1];
const ENTRA = { layout: true, initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: CURVA } };
const ETAPA_NOME = { plano_personagem: "personagem", cenas_claude: "cenas", render_personagem: "render", idiomas: "idiomas", trechos: "trechos",
  analise: "análise", plano: "plano das cenas", render_recorte: "render", lado_a_lado: "comparação", motor_pessoal: "animação", blocos3d: "animação 3D (Blocos)",
  roteiro: "roteiro", voz: "voz", tempos: "tempos", direcao: "direção", midia: "mídia", legenda: "legenda", render_cenas: "render",
  montagem: "montagem", miniatura: "miniatura", fonte: "vídeo", transcricao: "transcrição", momentos: "cortes", render_cortes: "cortes", animado: "animação" };
const fmt = n => Number(n || 0).toLocaleString("pt-BR");
const ehShort = p => !!p && (p.formato === "9:16" || ["cortes", "recorte"].includes(p.modo));
const frase = p => p.estado === "rodando" ? (ETAPA_NOME[p.etapa_atual] || "produzindo") + " em andamento"
  : p.estado === "falhou" ? "parou em " + (ETAPA_NOME[p.falhou_em] || "uma etapa")
  : p.estado === "pronto" ? "pronto" : p.falta ? (ETAPA_NOME[p.falta] || "próxima etapa") + " esperando você" : "rascunho";

// mesmo lugar que a tela atual abre para cada projeto (P.inicio em app.js)
function destino(p) {
  const n = encodeURIComponent(p.nome);
  if (p.modo === "cortes" || p.modo === "recorte") return hrefDe(`/p/${n}/cortes`);
  if (ehShort(p)) return hrefDe(`/p/${n}/curiosidades`);
  const producao = ["direcao", "midia", "legenda", "render_cenas", "montagem", "tempos", "animado", "plano_personagem", "render_personagem"].includes(p.falta)
    || (p.estado === "rodando" && p.ultima_ok && p.ultima_ok !== "roteiro");
  const et = p.estado === "pronto" ? "entrega" : producao ? "producao" : p.falta === "voz" || p.ultima_ok === "roteiro" ? "voz" : p.chars ? "roteiro" : "ideia";
  return hrefDe(`/p/${n}/${et}`);
}

// o Procurar tudo mora no casco (casco/Procurar.jsx) e abre por este evento ou por Ctrl K
const procurar = ev => { ev.preventDefault(); window.dispatchEvent(new Event("motor_morph:procurar")); };

export default function PainelListas({ fila, temMimico }) {
  const [pastas, setPastas] = useState(null);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const avisar = useAvisar();

  // o mesmo cancelar da Fila e de Projetos: quem olha a lista Em produção também precisa parar o vídeo
  const cancelar = p => cancelarProducao(p.nome)
    .then(r => { avisar(r && r.ok ? "Produção cancelada: o vídeo parou e pode ser retomado depois." : "Ele já tinha parado."); return fila.recarregar(); })
    .catch(e => avisar(e.message || String(e), "erro"));

  const lerPastas = () => api("/api/pastas").then(r => setPastas(r.pastas || [])).catch(() => setPastas("erro"));
  useEffect(() => { lerPastas(); }, []);

  const criar = async ev => {
    ev.preventDefault();
    const n = nome.trim();
    if (!n) return;
    try { await api("/api/pastas", { acao: "criar", nome: n }); setNome(""); setCriando(false); setErro(""); lerPastas(); }
    catch (e) { setErro(e.message); }
  };

  const ps = ((fila.dados && fila.dados.projetos) || []).filter(p => !p.arquivado)
    .sort((a, b) => (b.atualizado || "").localeCompare(a.atualizado || ""));
  const emProducao = ps.filter(p => p.estado === "rodando");
  const esperando = ps.filter(p => p.estado !== "rodando" && p.estado !== "pronto" && (p.falta || p.estado === "falhou"));
  const prontos = ps.filter(p => p.estado === "pronto");
  const Vazio = ({ texto }) => <li className="item-vazio">{fila.dados ? texto : fila.erro ? "ainda não disponível" : "carregando…"}</li>;

  return (
    <motion.div className="painel-secoes so-inteiro" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: CURVA, delay: 0.1 }}>
      <details className="secao-painel" open>
        <summary data-fn="nav_secoes_recolher">Em produção <span className="conta">{emProducao.length}</span></summary>
        <ul>
          {emProducao.length ? emProducao.map(p => {
            const pct = Math.round(Math.max(0, Math.min(1, +p.progresso || 0)) * 100);
            return (
              <motion.li key={p.nome} className="item-producao" {...ENTRA}>
                <a href={destino(p)} className="item-bloco" title={p.titulo} data-fn="barra_projetos">
                  <span className="item-titulo">{p.titulo || p.nome}</span>
                  <span className="item-meta"><span>{frase(p)}</span><span>{pct}%</span></span>
                  <span className="progresso"><span style={{ "--p": pct + "%" }}></span></span>
                </a>
                <span className="item-cancelar" data-fn="barra_cancelar_producao">
                  <DoisToques rotulo="Cancelar" sim="Sim, cancelar" titulo={PERGUNTA} className="bt bt-pequeno bt-fantasma fl-bt-cancelar"
                    icone={<X className="ico ico-p" />} aoConfirmar={() => cancelar(p)} />
                </span>
              </motion.li>
            );
          }) : <Vazio texto="Nada em produção agora" />}
        </ul>
      </details>

      <details className="secao-painel" open>
        <summary data-fn="nav_secoes_recolher">Esperando você <span className="conta ambar">{esperando.length}</span></summary>
        <ul>
          {esperando.length ? esperando.map(p => (
            <motion.li key={p.nome} {...ENTRA}>
              <a href={destino(p)} className="item-bloco item-espera" title={p.titulo} data-fn="barra_projetos">
                <span className="item-titulo">{p.titulo || p.nome}</span>
                <span className="item-meta"><span>{frase(p)}</span><span>{p.chars ? `${fmt(p.chars)} caracteres` : ""}</span></span>
              </a>
            </motion.li>
          )) : <Vazio texto="Nada esperando você" />}
        </ul>
      </details>

      <details className="secao-painel">
        <summary data-fn="nav_secoes_recolher">Prontos <span className="conta">{prontos.length}</span></summary>
        <ul>
          {prontos.length ? prontos.slice(0, 3).map(p => (
            <motion.li key={p.nome} {...ENTRA}>
              <a href={destino(p)} title={p.titulo} data-fn="barra_projetos"><Video className="ico ico-p" /><span className="reticencias">{p.titulo || p.nome}</span></a>
            </motion.li>
          )) : <Vazio texto="Nenhum vídeo pronto ainda" />}
          {prontos.length > 3 && <li><a href={hrefDe("/projetos")} title="Pastas e projetos" data-fn="barra_projetos">Ver todos os {prontos.length}</a></li>}
        </ul>
      </details>

      <details className="secao-painel" open>
        <summary data-fn="nav_secoes_recolher">Pastas</summary>
        <div className="chips pastas">
          {Array.isArray(pastas) ? pastas.map(n => (
            <a key={n} href={hrefDe("/projetos?pasta=" + encodeURIComponent(n))} className="chip" title={`Pasta ${n}: ver os vídeos dela`} data-fn="barra_projetos"><Folder className="ico" />{n}</a>
          )) : <span className="item-vazio">{pastas === "erro" ? "ainda não disponível" : "carregando…"}</span>}
          {criando ? (
            <form className="pasta-nova" onSubmit={criar}>
              <input className="campo" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} placeholder="Nome da pasta"
                aria-label="Nome da pasta nova" autoFocus onKeyDown={e => { if (e.key === "Escape") { setCriando(false); setNome(""); } }} />
              <button type="submit" className="chip" data-fn="barra_nova_pasta">Criar</button>
            </form>
          ) : (
            <button type="button" className="chip" onClick={() => setCriando(true)} title="Nova pasta" data-fn="barra_nova_pasta"><Plus className="ico" />Nova</button>
          )}
        </div>
        {erro && <p className="painel-aviso" role="alert">{erro}</p>}
        <div className="painel-acoes">
          <a href={hrefDe("/projetos")} title="Pôr numa pasta: no ⋯ de cada vídeo, em Projetos" data-fn="barra_por_na_pasta"><FolderInput className="ico ico-p" />Pôr numa pasta</a>
          <a href={hrefDe("/projetos")} title="Apagar só a pasta, ou a pasta e os vídeos: no ⋯ da pasta, em Projetos" data-fn="barra_apagar_pasta"><Trash2 className="ico ico-p" />Apagar pasta</a>
          <a href={hrefDe("/projetos")} title="Excluir o vídeo (vai para a Lixeira): no ⋯ dele, em Projetos" data-fn="barra_excluir_video"><Trash2 className="ico ico-p" />Excluir vídeo</a>
        </div>
      </details>

      <details className="secao-painel">
        <summary data-fn="nav_secoes_recolher">Atalhos</summary>
        <ul>
          <li><a href={hrefDe("/novo/longo")} title="Novo vídeo" data-fn="barra_novo_video"><Plus className="ico ico-p" />Novo vídeo</a></li>
          <li><a href="#procurar" role="button" onClick={procurar} title="Procurar projetos, blocos, ações, estilos, vozes e telas" data-fn="barra_procurar"><Search className="ico ico-p" />Procurar · Ctrl K</a></li>
          <li><a href="#procurar" role="button" onClick={procurar} title="Aprovar o bloco, mudar para aprovar automaticamente, trocar a IA de texto e trocar a voz" data-fn="barra_procurar_acoes"><Search className="ico ico-p" />Ações rápidas · Ctrl K</a></li>
          <li><a href={hrefDe("/bibliotecas")} title="Motores, músicas e sons" data-fn="barra_atalhos_telas"><Layers className="ico ico-p" />Bibliotecas</a></li>
          <li><a href={hrefDe("/bibliotecas/motion")} data-fn="barra_atalhos_telas"><Layers className="ico ico-p" />Bibliotecas de motion</a></li>
          <li><a href={hrefDe("/oraculo")} title="Oráculo: canais, conteúdos, agenda, notas e logins" data-fn="oraculo_botao_no_motor_morph"><Eye className="ico ico-p" />Oráculo</a></li>
          <li><a href={hrefDe("/cidade")} title="Cidade Motor MORPH: as ruas, as casas e o que cada moradora faz agora" data-fn="barra_atalhos_telas"><Castle className="ico ico-p" />Cidade</a></li>
          <li><a href={hrefDe("/cerebro")} data-fn="barra_atalhos_telas"><Sparkles className="ico ico-p" />IA de texto</a></li>
          {/* sem Mímico no menu da gratuita: lá ele só existe como vídeo de demonstração, na vitrine */}
          {temMimico && <li><a href={hrefDe("/mimico")} data-fn="barra_atalhos_telas"><Copy className="ico ico-p" />Mímico</a></li>}
          <li><a href="#/conexoes" title="Conexões e APIs" data-fn="barra_atalhos_telas"><Plug className="ico ico-p" />Conexões</a></li>
          <li><a href={hrefDe("/inteligencia")} data-fn="barra_atalhos_telas"><Sparkles className="ico ico-p" />Inteligência</a></li>
          <li><a href={hrefDe("/navegador")} data-fn="barra_atalhos_telas"><Globe className="ico ico-p" />Geração no navegador</a></li>
          <li><a href="#/marlene" title="Marlene · parceria: buscador de nichos (abre a página com o botão Acessar)" data-fn="marlene_parceira"><Coffee className="ico ico-p" />Marlene</a></li>
          <li><span className="item-breve em-breve" aria-disabled="true" data-fn="nav_estudios"><Film className="ico ico-p" />Faixa de estúdios<span className="selo selo-breve">em breve</span></span></li>
          {!SO_NOVA && <li><a href="/chat" title="Volta para a tela de antes (a interface anterior continua no programa)" data-fn="interface_nova_react"><ExternalLink className="ico ico-p" />Abrir a tela de antes</a></li>}
        </ul>
      </details>
    </motion.div>
  );
}

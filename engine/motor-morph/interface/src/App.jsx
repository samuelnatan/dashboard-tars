// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Component, useEffect, useMemo, useRef } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { TriangleAlert } from "lucide-react";
import Painel from "./casco/Painel.jsx";
import Conversa from "./casco/Conversa.jsx";
import Procurar from "./casco/Procurar.jsx";
import Novidades from "./casco/Novidades.jsx";
import Conserte from "./casco/Conserte.jsx";
import { Avisos } from "./casco/avisos.jsx";
import { ROTAS } from "./telas/indice.js";
import { SEM_RESPOSTA, useConfig, useFila, useFora } from "./dados.js";
import { casar, useRota } from "./rota.js";
import { useMovimento } from "./movimento.js";
import { avisarLigado } from "./telas/ajustes/dados.js";
import { AVATAR } from "./casco/conversa/dados.js";
import { api } from "./api.js";

const ENTRADA = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0.2 } },
  transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] },
};

function TelaErro({ mensagem, ir }) {
  return (
    <div className="conteudo">
      <div className="vazio" role="alert">
        <span className="vazio-ico"><TriangleAlert className="ico" /></span>
        <h3>Não deu para abrir esta tela</h3>
        <p>{mensagem}</p>
        <button type="button" className="bt bt-principal" onClick={() => ir("/")} data-fn="erro_tela">Voltar ao início</button>
      </div>
    </div>
  );
}

// erro ao desenhar uma tela não derruba o casco: mostra o aviso no lugar dela
class Guarda extends Component {
  constructor(props) {
    super(props);
    this.state = { erro: null };
  }
  static getDerivedStateFromError(erro) {
    return { erro };
  }
  render() {
    const e = this.state.erro;
    return e ? <TelaErro mensagem={String((e && e.message) || e)} ir={this.props.ir} /> : this.props.children;
  }
}

export default function App() {
  const { caminho, query, ir } = useRota();
  const fila = useFila();
  const config = useConfig();
  const mov = useMovimento();
  const fora = useFora();
  // instalação nova sem nenhuma IA respondendo: leva ao assistente UMA vez (a marca assistente_ok fica no config, como o assistente já grava)
  const levado = useRef(false);
  useEffect(() => {
    if (levado.current || caminho !== "/") return;
    levado.current = true;
    api("/api/preparo").then(p => p.abrir_assistente && api("/api/beta/concluir", {}).then(() => ir("/primeira-abertura"))).catch(() => {});
  }, [caminho, ir]);
  // para as peças do casco: depois de mexer num vídeo, reler a fila também avisa a tela aberta (useProjeto ouve "motor_morph:mudou")
  // "Avisar quando terminar" (Ajustes > Geral): o mesmo aviso do Windows da tela anterior (app.js avisarFim)
  const antes = useRef(null);
  useEffect(() => {
    const agora = fila.dados && fila.dados.projetos;
    if (!agora) return;
    const era = antes.current;
    antes.current = Object.fromEntries(agora.map(p => [p.nome, p.estado]));
    if (!era || !avisarLigado()) return;
    for (const p of agora) if (era[p.nome] === "rodando" && p.estado !== "rodando")
      new Notification(`MOTOR MORPH: ${p.titulo}`, { body: p.estado === "pronto" ? "Pronto." : p.estado === "falhou" ? `Parou com erro em ${p.falhou_em}.` : "Parou.", icon: AVATAR });
  }, [fila.dados]);
  const filaDoCasco = useMemo(() => ({ ...fila, recarregar: async () => { await fila.recarregar(); window.dispatchEvent(new Event("motor_morph:mudou")); } }), [fila]);
  // a tabela de telas é gerada (ferramentas/juntar_telas.py): cada tela recebe params (":id"), query, fila, config e ir
  // cerca: as classes e-<arquivo> que ligam o CSS desta tela (cada CSS de tela só vale dentro da classe dele, ver vite.config.js)
  let Tela = null, params = null, cerca = "";
  for (const [padrao, T, c] of ROTAS) {
    params = casar(padrao, caminho);
    if (params) { Tela = T; cerca = c; break; }
  }
  // versão sem Shorts, Cortes ou Mímico: o endereço deles mostra "Só na versão paga" em vez da tela (o P.fora da tela anterior)
  const daEtapa = (/^\/p\/[^/]+\/(\w+)/.exec(caminho) || [])[1];
  // portas pagas que não são o começo do endereço (o /turbo já é): [o que a versão não leva, item da vitrine]
  const porta = { "/estilos/importar": ["turbo", "estilo"], "/estilos/kit": ["turbo", "estilo"], "/oraculo/rotinas": ["turbo", "rotinas"],
    "/oraculo/analise": ["turbo", "analise"], "/personagens": ["shorts", "personagens"] }[caminho.replace(/\/+$/, "")];
  const soNaPaga = fora.includes(caminho.split("/")[1]) || (daEtapa === "cortes" && fora.includes("cortes"))
    || (["curiosidades", "educacional"].includes(daEtapa) && fora.includes("shorts")) || (!!porta && fora.includes(porta[0]));
  const paga = soNaPaga && ROTAS.find(r => r[0] === "/paga");
  // area = qual função a pessoa tentou abrir (a vitrine mostra essa em destaque)
  const area = porta ? porta[1] : daEtapa === "cortes" ? "cortes" : ["curiosidades", "educacional"].includes(daEtapa) ? "shorts"
    : caminho.startsWith("/shorts/biblioteca") ? "biblioteca" : caminho.split("/")[1];
  if (paga) { Tela = paga[1]; cerca = paga[2]; params = { area }; }
  // no Estúdio de Shorts a navegação é a barra de cima da própria tela, como no protótipo: o painel lateral sai e o tema muda
  const temaShorts = caminho.startsWith("/shorts") && !soNaPaga;
  useEffect(() => { document.body.classList.toggle("tema-shorts", temaShorts); }, [temaShorts]);

  // endereço sem tela nova: vai para a tela atual do programa (ir decide); endereço que nem lá existe cai no início dela
  // (só depois de o servidor dizer o que esta versão tem: antes disso não dá para saber se o endereço é de uma função paga)
  useEffect(() => { if (!Tela && fora !== SEM_RESPOSTA) ir(caminho); }, [Tela, caminho, ir, fora]);

  return (
    <MotionConfig reducedMotion={mov.modo === "sempre" ? "never" : mov.modo === "nunca" ? "always" : "user"}>
      <Avisos>
        <div className="moldura">
          {!temaShorts && <Painel fila={fila} config={config} rota={caminho} movimento={mov} />}
          <AnimatePresence mode="wait">
            <motion.main key={caminho} className={`principal${caminho === "/" ? " inicio" : ""} ${cerca}`} {...ENTRADA}>
              {/* sem este aviso, quem desligou as animações do Windows veria tudo parado sem saber por quê */}
              {mov.windowsParado && mov.modo === "sistema" && (
                <div className="aviso-movimento" role="status">
                  <span>O Windows deste computador está com as animações desligadas, por isso o MOTOR MORPH também fica parado.</span>
                  <button type="button" className="bt bt-pequeno bt-principal" onClick={() => mov.definir("sempre")} data-fn="interface_animacoes">Ligar as animações do MOTOR MORPH</button>
                  <button type="button" className="bt bt-pequeno" onClick={() => mov.definir("nunca")}>Deixar parado</button>
                </div>
              )}
              <Guarda key={caminho} ir={ir}>{soNaPaga && !paga ? <TelaErro mensagem="Esta parte só existe na versão paga do MOTOR MORPH." ir={ir} />
                : Tela && <Tela params={params} query={query} fila={fila} config={config} ir={ir} fora={fora} />}</Guarda>
            </motion.main>
          </AnimatePresence>
          {/* peças do casco com CSS próprio (conversa-nova.css): a classe é a cerca dele; ficam dentro da moldura, como o conversa.css pede */}
          <div className="e-conversa-nova" style={{ display: "contents" }}>
            <Conversa caminho={caminho} fila={filaDoCasco} config={config} ir={ir} />
            <Procurar fila={filaDoCasco} ir={ir} />
          </div>
          <Novidades />
          <Conserte ir={ir} />
        </div>
      </Avisos>
    </MotionConfig>
  );
}

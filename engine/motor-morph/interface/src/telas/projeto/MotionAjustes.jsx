// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Camera } from "lucide-react";
import { ELEM, INTENS, elLigado, proximaVariacao } from "./dadosPlano.js";
import { Chip, Seg } from "./Escolha.jsx";

// os mesmos nomes de mapa_obra.MODELOS no servidor
const CARTOES = [["balao", "Balão"], ["maquina", "Máquina de escrever"], ["galeria", "Galeria sombria"], ["cinematico", "Cinematográfico"], ["impasto", "Impasto (tinta a óleo)"], ["cinejornal", "Cinejornal"]];

// fotos e motion por cima (variações), efeito, onde entra e câmera do vídeo
export default function MotionAjustes({ p, base, ocupado, gravar }) {
  const e = p.entrada || {}, m = e.motion || {}, ac = e.acabamento || {}, el = (e.motion_direcao || {}).elementos || {};
  const cam = base.cam || {}, vars = base.vars;
  // só os cartões que vieram nesta instalação: a gratuita traz um só, e o servidor trocava qualquer outra escolha por ele (11/12)
  const cartoes = (base.figuras && CARTOES.filter(([k]) => base.figuras.includes(k))) || [];
  const opFig = cartoes.length ? cartoes : CARTOES;
  const figura = opFig.some(([k]) => k === e.figura_texto) ? e.figura_texto : opFig[0][0];
  const camV = m.camera === "dinamica" && cam.dinamica ? "dinamica" : m.camera === "estatica" ? "estatica" : "";
  const variar = (campo, v) => gravar("var-" + campo, en => ({ acabamento: proximaVariacao(en.acabamento || {}, campo, v) }));
  const elem = k => gravar("elem", en => {
    const md = en.motion_direcao || {}, at = md.elementos || {};
    return { motion_direcao: { ...md, elementos: { ...at, [k]: !elLigado(at, k) } } };
  });
  const chipsVar = (campo, lista) => (
    <div className="pp-chips">
      <Chip ligado={!(ac[campo] || []).length} onClick={() => variar(campo, "")} disabled={!!ocupado}>Sorteio automático</Chip>
      {lista.map(k => <Chip key={k} ligado={(ac[campo] || []).includes(k)} onClick={() => variar(campo, k)} disabled={!!ocupado}>{k.replace(/_/g, " ")}</Chip>)}
    </div>
  );
  const semVar = <small className="pp-dica">As variações ainda não estão disponíveis nesta instalação.</small>;

  return (
    <section className="cartao" aria-labelledby="pp-ajustes-tit">
      <div className="cartao-cab"><h3 id="pp-ajustes-tit" className="titulo-secao">Motion por cima e câmera</h3></div>
      <div className="pp-linhas">
        <div className="pp-linha" data-fn="nv_sorteio">
          <span className="pp-linha-nome">Fotos</span>
          <div className="pp-linha-valor">
            {vars.coreografias.length ? <>{chipsVar("coreografias_so", vars.coreografias)}
              <small className="pp-dica">como a foto entra na tela: marque as que este vídeo pode usar, ou deixe no sorteio</small></> : semVar}
          </div>
        </div>
        <div className="pp-linha" data-fn="nv_sorteio">
          <span className="pp-linha-nome">Motion por cima</span>
          <div className="pp-linha-valor">
            {vars.animacoes.length ? <>{chipsVar("animacoes_so", vars.animacoes)}
              <small className="pp-dica">como o texto e os números entram por cima da filmagem</small></> : semVar}
          </div>
        </div>

        <div className="pp-linha" data-fn="nv_efeito">
          <span className="pp-linha-nome">Efeito</span>
          <div className="pp-linha-valor">
            <Seg nome="intens" rotulo="Efeito" opcoes={INTENS} valor={e.edicao_intensidade || "media"} desligado={ocupado === "intens"}
              aoEscolher={v => gravar("intens", () => ({ edicao_intensidade: v }))} />
          </div>
        </div>
        <div className="pp-linha" data-fn="nv_efeito">
          <span className="pp-linha-nome">Onde entra</span>
          <div className="pp-linha-valor">
            <div className="pp-chips" role="group" aria-label="Onde o motion entra">
              {ELEM.map(([k, n]) => <Chip key={k} ligado={elLigado(el, k)} onClick={() => elem(k)} disabled={!!ocupado}>{n}</Chip>)}
            </div>
          </div>
        </div>
        <div className="pp-linha" data-fn="nv_cartao_figura">
          <span className="pp-linha-nome">Figura em foco</span>
          <div className="pp-linha-valor">
            <Seg nome="figura" rotulo="Modelo do cartão da figura em foco" quebra opcoes={opFig} valor={figura} desligado={ocupado === "figura"}
              aoEscolher={v => gravar("figura", () => ({ figura_texto: v }))} />
            <small className="pp-dica">{opFig.length > 1 ? `o cartão com o comentário da figura em foco; sem escolha, vale o ${opFig[0][1]}`
              : `o cartão com o comentário da figura em foco: nesta instalação vem o modelo ${opFig[0][1]}`}</small>
          </div>
        </div>

        <div className="pp-linha" data-fn="nv_camera">
          <span className="pp-linha-nome">Câmera</span>
          <div className="pp-linha-valor">
            <Seg nome="camera" rotulo="Câmera do vídeo" quebra valor={camV} desligado={ocupado === "camera"}
              aoEscolher={v => gravar("camera", en => ({ motion: { ...(en.motion || {}), camera: v } }))}
              opcoes={[["estatica", "Câmera estática (sem custo extra)"],
                ["dinamica", `Câmera dinâmica (um pouco mais de uso da IA, +~${cam.extra_tokens_pct || 9}%, nas cenas do Claude MOTOR MORPH)`,
                  cam.dinamica ? undefined : "Câmera dinâmica não disponível nesta instalação", !cam.dinamica]]} />
            {!camV && <small className="pp-dica">sem escolha: segue o estilo</small>}
            {!cam.dinamica && <small className="pp-dica">Câmera dinâmica não disponível nesta instalação</small>}
            <button type="button" className="bt bt-pequeno em-breve" disabled aria-disabled="true" data-fn="nv_camera_25d">
              <Camera className="ico ico-p" />Câmera 2.5D nas cenas prontas<span className="selo selo-breve">em breve</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Feather, Lightbulb, Sparkles } from "lucide-react";
import Segmentos from "./Segmentos.jsx";
import { IDIOMAS, TIPOS } from "./dados.js";

const OPCOES_TIPO = TIPOS.map(([v, rotulo, dica]) => ({ v, rotulo, dica }));

// o miolo do cartão "A ideia": serve ao criar (sem projeto) e na etapa Ideia (grava ao sair de cada linha)
export default function CamposIdeia({ v, mudar, sair = () => {}, canais, canaisErro, aoTentarCanais, tipo, aoTipo, ocupado, pedido, temaRef, nota, erroTema }) {
  const campo = k => ({ value: v[k] || "", onChange: ev => mudar(k, ev.target.value), onBlur: () => sair(k) });
  return (
    <>
      <div className="bloco-cab">
        <span className="bloco-ico"><Lightbulb className="ico" /></span>
        <div className="bloco-tit"><h3 id="t-ideia">A ideia</h3><p>Nada roda ainda: o projeto nasce como rascunho e só produz quando você mandar.</p></div>
      </div>

      {pedido && (
        <div className="pedido">
          <Feather className="ico ico-p" />
          <div><span className="rotulo">Pedido do vídeo</span><p>“{pedido}”</p></div>
        </div>
      )}

      <div className="campos">
        <div className="campo-bloco campo-largo" data-fn="nv_tema">
          <label className="rotulo" htmlFor="c-titulo">Tema</label>
          <input ref={temaRef} className="campo" id="c-titulo" type="text" maxLength={160} placeholder="Ex.: o cão que virou soldado" {...campo("titulo")}
            aria-invalid={!!erroTema} aria-describedby={erroTema ? "c-titulo-erro" : undefined} />
          {erroTema && <p id="c-titulo-erro" className="texto-p dica-erro">{erroTema}</p>}
        </div>
        <div className="campo-bloco" data-fn="nv_angulo_publico_tom">
          <label className="rotulo" htmlFor="c-texto">Ângulo</label>
          <textarea className="campo proj-area" id="c-texto" rows={2} maxLength={2000} placeholder="o que você quer contar, em uma ou duas frases" {...campo("texto")} />
          <div className="contador"><span>{(v.texto || "").length}/2.000 caracteres</span></div>
        </div>
        <div className="campo-bloco" data-fn="nv_angulo_publico_tom">
          <label className="rotulo" htmlFor="c-publico">Público</label>
          <input className="campo" id="c-publico" type="text" maxLength={120} placeholder="Ex.: geral, quem gosta de cães e de história" {...campo("publico")} />
        </div>
        <div className="campo-bloco campo-largo" data-fn="nv_angulo_publico_tom">
          <label className="rotulo" htmlFor="c-tom">Tom</label>
          <div className="campo-com-bt">
            <input className="campo" id="c-tom" type="text" maxLength={160} placeholder="Ex.: documental, emocionante" {...campo("tom")} />
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Ainda não existe no MOTOR MORPH">
              <Sparkles className="ico ico-p" />Sugerir tom com IA<span className="selo selo-breve">em breve</span>
            </button>
          </div>
          <span className="campo-nota">Escreva do seu jeito. Na etapa Referência, a Motor MORPH também lê o tom dos roteiros que você anexar.</span>
        </div>
        <div className="campo-bloco" data-fn="nv_idioma">
          <label className="rotulo" htmlFor="c-idioma">Idioma do vídeo</label>
          <input className="campo" id="c-idioma" type="text" list="c-idiomas" maxLength={40} placeholder="Português (Brasil)" {...campo("idioma")} />
          <datalist id="c-idiomas">{IDIOMAS.map(i => <option key={i} value={i} />)}</datalist>
        </div>
        <div className="campo-bloco" data-fn="nv_canal">
          <label className="rotulo" htmlFor="c-canal">Canal associado</label>
          <select className="campo" id="c-canal" value={v.canal || ""} disabled={ocupado === "canal"}
            title="Com o canal escolhido, o roteiro evita repetir a abertura e os lugares dos últimos vídeos dele"
            onChange={ev => { mudar("canal", ev.target.value); sair("canal", ev.target.value); }}>
            <option value="">nenhum (sem memória do canal)</option>
            {canais.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {canaisErro ? (
            <span className="campo-nota" role="alert">Não deu para ler os canais: {canaisErro}{" "}
              <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoTentarCanais}>Tentar de novo</button>
            </span>
          ) : (
            <span className="campo-nota">{canais.length ? "Com o canal, o roteiro evita repetir a abertura e os lugares dos últimos vídeos dele." : "Nenhum canal com memória ainda."}</span>
          )}
        </div>
        <div className="campo-bloco campo-largo" data-fn="nv_texto_capa">
          <label className="rotulo" htmlFor="c-capa">Texto da capa</label>
          <input className="campo" id="c-capa" type="text" maxLength={60} placeholder="opcional: vazio, a IA escolhe (ex.: CASAS *BARATAS|!QUE NINGUÉM QUER)" {...campo("texto_capa")} />
          <div className="contador"><span>{(v.texto_capa || "").length}/60 caracteres</span><span>Poucas palavras, fortes.</span></div>
        </div>
        <div className="campo-bloco campo-largo" data-fn="nv_tipo_video">
          <span className="rotulo" id="t-tipo">Tipo de vídeo</span>
          <Segmentos nome="tipo-video" rotuloId="t-tipo" opcoes={OPCOES_TIPO} valor={tipo} aoEscolher={aoTipo} desligado={ocupado === "tipo"} />
          <span className="campo-nota">Define a pré-produção (material e câmera); dá para mudar cada um depois.</span>
        </div>
      </div>
      {nota && <p className="sub-nota">{nota}</p>}
    </>
  );
}

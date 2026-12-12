// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { Check, Cpu, Headphones, Mic, Music, Play, Sparkles, Volume2, VolumeX, Wind } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { etapaOk, seg } from "../projeto/comum.js";
import { pct, previaMixagem } from "./dados.js";

// uma faixa da mesa: nome, onda ilustrativa e o controle de volume
function Faixa({ cor, Icone, nome, sub, calada, children }) {
  return (
    <div className={"au-faixa au-faixa-" + cor + (calada ? " calada" : "")}>
      <div className="au-faixa-nome">
        <span className="au-faixa-ico"><Icone className="ico ico-p" /></span>
        <span className="au-faixa-txt"><strong>{nome}</strong><span>{sub}</span></span>
      </div>
      <div className="au-onda" aria-hidden="true"><span className="au-onda-forma" /></div>
      <div className="au-faixa-vol">{children}</div>
    </div>
  );
}

// faixa que o servidor ainda não mistura: aparece no lugar, desligada
function VolumeBreve({ nome }) {
  return (
    <>
      <button type="button" className="au-mudo" disabled aria-disabled="true" aria-label={`Silenciar ${nome} (em breve)`} title="Em breve"><Volume2 className="ico ico-p" /></button>
      <span className="selo selo-breve">em breve</span>
    </>
  );
}

export default function Faixas({ p, id, mus, mudarMus, musicas, eventos, salvarMusAgora, bloqueado, avisar }) {
  const [ouvindo, setOuvindo] = useState(false);
  const [mix, setMix] = useState(null);
  const [aplicando, setAplicando] = useState(false);
  const [aplicado, setAplicado] = useState(false);
  const podeOuvir = !!p.voz && mus.ligada && !!mus.musica;
  const faixa = mus.musica && (musicas || []).find(f => f.caminho === mus.musica);
  const subMus = !mus.ligada ? "desligada" : faixa ? `${faixa.nome}${mus.reduzir_na_fala ? " · abaixa na fala" : ""}`
    : mus.musica ? "faixa escolhida" : "nenhuma faixa escolhida";
  const dur = p.voz && p.voz.duracao;
  const marcas = dur ? [0, dur / 3, (2 * dur) / 3, dur].map(seg) : [];
  const podeAplicar = etapaOk(p, "render_cenas") && !bloqueado;
  const dica = !p.voz ? "Gere a narração (etapa Voz) para ouvir a mixagem."
    : podeOuvir ? "Ouça um trecho para conferir o equilíbrio entre voz, música e efeitos." : "Escolha uma faixa para ouvir a mixagem.";

  // grava antes de mixar: a prévia usa o que está salvo no projeto
  const ouvir = async () => {
    setOuvindo(true);
    try { await salvarMusAgora(); const r = await previaMixagem(id); setMix({ url: r.url, n: Date.now() }); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setOuvindo(false); }
  };
  const aplicar = async () => {
    setAplicando(true);
    try { await salvarMusAgora(); setAplicado(true); avisar("Mixagem salva no projeto."); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setAplicando(false); }
  };

  return (
    <section className="cartao" aria-labelledby="au-faixas-tit">
      <div className="cartao-cab au-quebra">
        <div className="au-grupo">
          <h2 className="titulo-secao" id="au-faixas-tit">Faixas</h2>
          <span className="texto-p">Ondas ilustrativas</span>
        </div>
        <div className="au-grupo">
          <span className="selo selo-breve">Pico: ainda não disponível</span>
          <button type="button" className="bt bt-pequeno bt-fantasma" onClick={ouvir} disabled={!podeOuvir || ouvindo}
            title="Narração com a música, 30 s, mixados na placa de vídeo" data-fn="so_mixagem_video">
            <Headphones className="ico ico-p" />{ouvindo ? "Mixando na placa de vídeo…" : "Ouvir trecho de teste (placa de vídeo)"}
          </button>
        </div>
      </div>

      <div className="au-regua" aria-hidden="true">
        <span />
        <div className="au-regua-tempos">{marcas.length ? marcas.map((m, i) => <span key={i}>{m}</span>) : <span>sem narração ainda</span>}</div>
        <span />
      </div>

      <Faixa cor="narracao" Icone={Mic} nome="Narração" sub={p.voz ? "voz do projeto" : "ainda não narrada"}>
        <button type="button" className="au-mudo" disabled aria-disabled="true" aria-label="Silenciar Narração (em breve)" title="Em breve"><Volume2 className="ico ico-p" /></button>
        <input type="range" className="au-volume" min={-12} max={6} step={1} value={mus.voz_db} style={{ "--v": pct(mus.voz_db, -12, 6) }}
          aria-label="Volume da Narração" onChange={ev => mudarMus({ voz_db: +ev.target.value })} />
        <output className="au-vol-valor">{mus.voz_db} dB</output>
      </Faixa>

      <Faixa cor="musica" Icone={Music} nome="Música" sub={subMus} calada={!mus.ligada}>
        <button type="button" className="au-mudo" aria-pressed={!mus.ligada} aria-label={mus.ligada ? "Silenciar Música" : "Ligar a Música"}
          title={mus.ligada ? "Silenciar" : "Ligar o som"} onClick={() => mudarMus({ ligada: !mus.ligada })}>
          {mus.ligada ? <Volume2 className="ico ico-p" /> : <VolumeX className="ico ico-p" />}
        </button>
        <input type="range" className="au-volume" min={-40} max={-6} step={1} value={mus.musica_db} style={{ "--v": pct(mus.musica_db, -40, -6) }}
          aria-label="Volume da Música" onChange={ev => mudarMus({ musica_db: +ev.target.value })} />
        <output className="au-vol-valor">{mus.musica_db} dB</output>
      </Faixa>

      <Faixa cor="efeitos" Icone={Sparkles} nome="Efeitos" sub={`${eventos} evento${eventos === 1 ? "" : "s"} · ganho de cada um na lista abaixo`}>
        <VolumeBreve nome="Efeitos" />
      </Faixa>

      <Faixa cor="ambiente" Icone={Wind} nome="Ambiente" sub="som de ambiente">
        <VolumeBreve nome="Ambiente" />
      </Faixa>

      <div className="au-faixas-pe">
        <button type="button" className="bt" onClick={ouvir} disabled={!podeOuvir || ouvindo}
          title="Primeiros 30 s da narração com a música, mixados na placa de vídeo" data-fn="so_mixagem_video">
          <Play className="ico ico-p" />{ouvindo ? "Mixando na placa de vídeo…" : "Ouvir mixagem (30 s, placa de vídeo)"}
        </button>
        <button type="button" className="bt" disabled aria-disabled="true">
          <Cpu className="ico ico-p" />Prévia real (placa de vídeo)<span className="selo selo-breve">em breve</span>
        </button>
        <button type="button" className="bt bt-principal au-empurra" onClick={aplicar} disabled={!podeAplicar || aplicando}
          title={etapaOk(p, "render_cenas") ? "Leva a nova mixagem para a montagem" : "Disponível depois do render das cenas"} data-fn="so_mixagem_video">
          <Check className="ico ico-p" />{aplicando ? "Salvando…" : "Aplicar mixagem"}
        </button>
      </div>
      <p className="texto-p au-nota">{dica}</p>
      {mix && <audio key={mix.n} className="au-player" controls autoPlay src={mix.url} aria-label="Prévia da mixagem" />}
      {aplicado && (
        <p className="texto-p au-nota" role="status">
          Mixagem salva. Para refazer a montagem com ela (placa de vídeo), abra a{" "}
          <a href={hrefDe("/p/" + U(id) + "/producao")}>Produção</a>.
        </p>
      )}
    </section>
  );
}

// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { CircleHelp, Dices, History, Play, RotateCcw, Save } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Abas from "./Abas.jsx";
import FaixaExplica, { useFaixa } from "./FaixaExplica.jsx";
import MotorVoz from "./MotorVoz.jsx";
import { CampoNum, Deslizador, Fixo, Grupo, Interruptor } from "./CamposAjuste.jsx";
import { PADRAO, useMovimento, useVoz, virgula } from "./comum.js";
import { AJ, NATIVOS, NUM_Q, camposDoServidor, lerAjustes, montarCampos, rascunhoQ, restaurarAjustes, salvarAjustes } from "./dadosBiblioteca.js";
import "../../estilo/vozes-biblioteca.css";

const ATALHOS = [[8, "Rápido"], [16, "Equilibrado"], [32, "Estúdio"]];
const MODELOS = ["tiny", "base", "small", "medium"];

export default function AjustesMotor({ fila }) {
  const avisar = useAvisar();
  const erroAviso = useCallback(e => avisar(e && e.message ? e.message : String(e), "erro"), [avisar]);
  const { v, mudar, mudarAjuste } = useVoz();
  const m = useMovimento();
  const faixa = useFaixa("motor_morph_faixa_vozes_motor");
  const [q, setQ] = useState(() => rascunhoQ(v.ajustes));
  const [aj, setAj] = useState(null);
  const [camp, setCamp] = useState({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [confirma, setConfirma] = useState(false);
  const [abertos, setAbertos] = useState({});

  const carregar = useCallback(async () => {
    try { const r = await lerAjustes(); setAj(r); setCamp(camposDoServidor(r)); setErro(""); }
    catch (e) { setErro(e.message || String(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const mq = (k, x) => setQ(a => ({ ...a, [k]: x }));
  const mc = (k, x) => setCamp(a => ({ ...a, [k]: x }));
  const alternar = k => setAbertos(a => ({ ...a, [k]: !a[k] }));
  // atalho de passos e chaves valem na hora, como na tela atual; os números esperam o Salvar
  const atalho = n => { mq("num_step", String(n)); mudarAjuste("num_step", n); };

  const salvar = async () => {
    setOcupado("salvar");
    try {
      const novos = { ...v.ajustes };
      NUM_Q.forEach(k => { novos[k] = q[k] === "" ? null : +q[k]; });
      mudar("ajustes", novos);
      if (aj) { const r = await salvarAjustes(montarCampos(camp, aj.fabrica || {})); setAj(r); setCamp(camposDoServidor(r)); }
      avisar("Ajustes salvos. Valem na próxima geração.");
    } catch (e) { erroAviso(e); } finally { setOcupado(""); }
  };
  const restaurar = async () => {
    setConfirma(false); setOcupado("restaurar");
    try {
      const r = await restaurarAjustes();
      setAj(r); setCamp(camposDoServidor(r));
      mudar("ajustes", { ...PADRAO }); setQ(rascunhoQ(PADRAO));
      avisar("Valores de fábrica.");
    } catch (e) { erroAviso(e); } finally { setOcupado(""); }
  };

  const campo = k => {
    const [nome, sub, un] = AJ[k], f = ((aj && aj.fabrica) || {})[k], id = "vb-aj-" + k.replace(/\W/g, "-");
    if (typeof f === "boolean") return <Interruptor key={k} id={id} rotulo={nome} sub={sub} ligado={camp[k]} aoMudar={x => mc(k, x)} />;
    if (k === "revisao_whisper.modelo") return (
      <div className="vb-par" key={k}>
        <label htmlFor={id}>{nome}{sub && <small>{sub}</small>}</label>
        <select className="campo vb-sel" id={id} value={camp[k] || ""} onChange={ev => mc(k, ev.target.value)}>
          {!camp[k] && <option value="">—</option>}
          {MODELOS.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
    return <CampoNum key={k} id={id} rotulo={nome} sub={sub} unidade={un} step="any" valor={camp[k] ?? ""} title={`fábrica: ${f ?? "—"}`} aoMudar={x => mc(k, x)} />;
  };
  const doServidor = lista => (aj ? lista.map(campo) : <p className="texto-p">{erro ? "Não deu para ler estes ajustes do servidor." : "Carregando os ajustes do servidor…"}</p>);
  const nativo = ([k, n, s, mi, ma, st]) => <CampoNum key={k} id={"vb-q-" + k} rotulo={n} sub={s} min={mi} max={ma} step={st} valor={q[k]} aoMudar={x => mq(k, x)} />;

  return (
    <div className="vb">
      <header className="topo-tela">
        <div>
          <span className="rotulo">Vozes</span>
          <h1 className="titulo-cursivo">Ajustes do motor</h1>
          <p className="subtitulo">Ajuste como a voz é gerada. As mudanças valem a partir da próxima narração.</p>
        </div>
        <div className="vb-topo-acoes">
          <button type="button" className="bt bt-fantasma bt-icone" aria-label="O que esta tela faz" title="O que esta tela faz" aria-expanded={faixa.aberta} onClick={() => faixa.mudar(!faixa.aberta)}><CircleHelp className="ico" /></button>
          <a className="bt bt-principal" href={hrefDe("/voz")} title="Testa a primeira frase do seu texto com os ajustes atuais, na tela Gerar" data-fn="vz_gerar"><Play className="ico" aria-hidden="true" />Ouvir uma frase antes</a>
        </div>
      </header>

      <Abas ativa="ajustes" />
      <FaixaExplica faixa={faixa}>ajusta como o motor de voz do MOTOR MORPH gera a fala. O que já foi narrado fica no Histórico, para ouvir, baixar e refazer blocos.</FaixaExplica>

      <div className="vb-aj-grade">
        <motion.section className="cartao" aria-labelledby="vb-t-ajustes" {...m.entra(0)}>
          <div className="cartao-cab vb-cab-col">
            <h2 className="titulo-secao" id="vb-t-ajustes">Ajustes do motor</h2>
            <p className="texto-p">Valem para gerar nesta tela (guardados neste computador). Nos projetos, a tela de Voz do projeto guarda os seus.</p>
          </div>
          {erro && (
            <div className="vb-alerta" role="alert">
              <span>Não deu para ler os ajustes do servidor: {erro}</span>
              <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
            </div>
          )}

          <div data-fn="vz_qualidade">
            <Deslizador id="vb-passos" rotulo="Passos" valor={q.num_step} aoMudar={x => mq("num_step", x)} min={4} max={64} step={1} mostra={`${q.num_step || "—"} passos`}
              extremos={["4 · mais rápido", "64 · mais limpo"]} sub="Passos (mais = mais limpo e mais lento)">
              <div className="segmentos seg-pilula vb-passos-seg" role="group" aria-label="Atalho de passos">
                {ATALHOS.map(([n, r]) => (
                  <button key={n} type="button" className={+q.num_step === n ? "ativo" : ""} aria-pressed={+q.num_step === n} onClick={() => atalho(n)}>
                    {+q.num_step === n && <motion.span layoutId="vb-passos" className="pilula" transition={m.pilula} aria-hidden="true" />}
                    <span className="seg-texto">{r} ({n})</span>
                  </button>
                ))}
              </div>
            </Deslizador>
          </div>

          <div className="vb-ajuste" data-fn="vz_busca_rapida">
            <Interruptor id="vb-busca-rapida" rotulo="Busca rápida" sub="Busca curta, 7× mais rápida." ligado={false} aoMudar={() => {}} desligado breve />
          </div>

          <div data-fn="vz_qualidade">
            <Deslizador id="vb-velocidade" rotulo="Velocidade" valor={q.speed} aoMudar={x => mq("speed", x)} min={0.5} max={1.5} step={0.05}
              mostra={`${virgula(Number(q.speed || 1).toFixed(2))}×`} extremos={["Mais calma", "Mais rápida"]} sub="da fala" />
          </div>

          <div className="vb-ajuste" data-fn="vz_revisao_whisper">
            <Interruptor id="vb-revisar" rotulo="Revisão" sub="o Whisper ouve cada bloco e refaz o que sair errado (até 2×). O que ela confere fica em Revisão pelo Whisper, logo abaixo." ligado={v.revisar} aoMudar={x => mudar("revisar", x)} />
          </div>

          <div data-fn="vz_qualidade">
            <Grupo id="vb-g-fidelidade" titulo="Fidelidade e duração" conta={2} aberto={abertos.fid} aoAlternar={() => alternar("fid")}>
              <Deslizador id="vb-cfg" rotulo="CFG (guidance)" valor={q.guidance_scale} aoMudar={x => mq("guidance_scale", x)} min={0} max={4} step={0.1}
                mostra={virgula(Number(q.guidance_scale || 0).toFixed(1))} extremos={["Mais solta", "Mais fiel ao texto"]} sub="o quanto segue a voz e o texto" />
              <CampoNum id="vb-duracao" rotulo="Duração" sub="segundos, opcional (vazio = o modelo decide)" min={0.5} max={600} step={0.5} unidade="s" placeholder="automática" valor={q.duration} aoMudar={x => mq("duration", x)} />
            </Grupo>
          </div>

          <div data-fn="vz_chiado_semente">
            <Grupo id="vb-g-limpeza" titulo="Limpeza e preparo" conta={4} aberto={abertos.limp} aoAlternar={() => alternar("limp")}>
              <Interruptor id="vb-chiado" rotulo="Tirar chiado" sub="denoise" ligado={!!v.ajustes.denoise} aoMudar={x => mudarAjuste("denoise", x)} />
              <Interruptor id="vb-preparar" rotulo="Preparar o texto" sub="o modelo arruma o texto antes de falar" ligado={v.ajustes.preprocess_prompt !== false} aoMudar={x => mudarAjuste("preprocess_prompt", x)} />
              <Interruptor id="vb-pontas" rotulo="Tirar silêncios das pontas" sub="no começo e no fim do áudio" ligado={v.ajustes.postprocess_output !== false} aoMudar={x => mudarAjuste("postprocess_output", x)} />
              <CampoNum id="vb-semente" rotulo="Semente" sub="repete o mesmo resultado" placeholder="aleatória" valor={q.seed} aoMudar={x => mq("seed", x)}>
                <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Sortear uma semente" title="Sortear uma semente" onClick={() => mq("seed", String(Math.floor(Math.random() * 900000) + 100000))}><Dices className="ico ico-p" /></button>
              </CampoNum>
              <span className="texto-p">Mesma semente, mesmo texto: sai a mesma fala. Vazia: muda a cada vez.</span>
            </Grupo>
          </div>

          <div data-fn="vz_texto_longo">
            <Grupo id="vb-g-longo" titulo="Texto longo" conta={5} aberto={abertos.longo} aoAlternar={() => alternar("longo")}>
              <Fixo rotulo="Tamanho do bloco" sub="o OmniVoice lê melhor em pedaços" valor="220 car. (fixo)" />
              {doServidor(["min_chunk_chars", "empacotar_frases", "pausas_ms.oracao", "pausas_ms.frase", "pausas_ms.paragrafo"])}
              <Fixo rotulo="Retomar de onde parou" sub="se o PC cair no meio" valor="ligado (sempre)" />
            </Grupo>
          </div>

          <div data-fn="vz_volume">
            <Grupo id="vb-g-volume" titulo="Volume e emendas" conta={6} aberto={abertos.vol} aoAlternar={() => alternar("vol")}>
              {doServidor(["volume.target_lufs", "volume.max_gain_db", "volume.max_dbtp", "emendas.crossfade_ms", "emendas.trim_threshold_db", "emendas.trim_margin_ms"])}
            </Grupo>
          </div>

          <div data-fn="vz_whisper_ajustes">
            <Grupo id="vb-g-whisper" titulo="Revisão pelo Whisper" conta={6} aberto={abertos.wh} aoAlternar={() => alternar("wh")}>
              {doServidor(["revisao_whisper.modelo", "revisao_whisper.max_tentativas_extra", "revisao_whisper.cobertura_min", "revisao_whisper.cobertura_max", "revisao_whisper.multiplo_desvio", "revisao_whisper.wer_idioma"])}
            </Grupo>
          </div>

          <div data-fn="vz_nativos">
            <Grupo id="vb-g-nativos" titulo="Ajustes nativos do modelo (avançado)" conta={NATIVOS.length} aberto={abertos.nat} aoAlternar={() => alternar("nat")}>
              <span className="texto-p">Mexa só se a voz sair estranha. Os ajustes do motor de voz do MOTOR MORPH. "Restaurar" volta todos ao padrão de fábrica.</span>
              {NATIVOS.map(nativo)}
            </Grupo>
          </div>

          <div className="vb-motor-pe" data-fn="vz_restaurar">
            <span className="texto-p vb-pe-dica">O motor usa os valores novos na próxima geração.</span>
            {confirma ? (
              <span className="fila" role="group" aria-label="Confirmar a volta aos valores de fábrica">
                <button type="button" className="bt bt-pequeno" onClick={restaurar}>Sim, voltar à fábrica</button>
                <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setConfirma(false)}>Não</button>
              </span>
            ) : (
              <button type="button" className="bt bt-fantasma bt-pequeno" disabled={!!ocupado} onClick={() => setConfirma(true)}>
                <RotateCcw className="ico ico-p" aria-hidden="true" />{ocupado === "restaurar" ? "Restaurando…" : "Restaurar o padrão de fábrica"}
              </button>
            )}
            <button type="button" className="bt bt-principal bt-pequeno" disabled={!!ocupado} onClick={salvar}>
              <Save className="ico ico-p" aria-hidden="true" />{ocupado === "salvar" ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </motion.section>

        <div className="pilha">
          <MotorVoz fila={fila} erroAviso={erroAviso} />
          <motion.section className="cartao pilha" aria-labelledby="vb-t-hist" {...m.entra(1)}>
            <h2 className="titulo-secao" id="vb-t-hist">Histórico</h2>
            <p className="texto-p">Ouça de novo tudo o que já foi gerado nas Vozes, baixe o áudio e refaça só os blocos ruins.</p>
            <a className="bt bt-pequeno vb-auto" href={hrefDe("/voz/historico")} data-fn="vz_historico"><History className="ico ico-p" aria-hidden="true" />Abrir o histórico</a>
          </motion.section>
        </div>
      </div>
    </div>
  );
}

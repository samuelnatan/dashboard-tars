// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Cpu, Power, PowerOff, RefreshCw, ScrollText } from "lucide-react";
import { controlarMotor, lerMotor } from "./dadosBiblioteca.js";

export default function MotorVoz({ fila, erroAviso }) {
  const [m, setM] = useState(null);
  const [lendo, setLendo] = useState(false);
  const [quando, setQuando] = useState("");
  const [acao, setAcao] = useState("");
  const ler = useCallback(async () => {
    setLendo(true);
    try { setM(await lerMotor()); } catch (e) { setM({ erro: e.message || String(e) }); }
    finally { setLendo(false); setQuando(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })); }
  }, []);
  useEffect(() => { ler(); }, [ler]);
  const controlar = async a => {
    setAcao(a);
    try { await controlarMotor(a); await ler(); } catch (e) { erroAviso(e); } finally { setAcao(""); }
  };
  const carregado = !!m && !m.erro && (m.model_loaded || m.loaded || m.status === "ready");
  const placa = fila && fila.dados ? fila.dados.placa : undefined;
  return (
    <section className="cartao" aria-labelledby="vb-t-motor-voz">
      <div className="cartao-cab vb-cab-col"><h2 className="titulo-secao" id="vb-t-motor-voz">Motor de voz</h2></div>
      <div className="vb-motor-estado">
        <span className="vb-motor-ico" aria-hidden="true"><Cpu className="ico" /></span>
        <div>
          <strong>OmniVoice do MOTOR MORPH</strong>
          <span className="texto-p">dentro do MOTOR MORPH · não precisa de outro programa aberto</span>
        </div>
      </div>
      <dl className="vb-motor-linhas">
        <div><dt>Situação</dt><dd>{!m ? "lendo…" : m.erro ? "desligado" : carregado ? <><span className="ponto" aria-hidden="true" />carregado na placa</> : <><span className="ponto lilas" aria-hidden="true" />pronto (fora da placa)</>}</dd></div>
        <div><dt>Placa de vídeo</dt><dd>{placa ? (placa.ocupada ? `ocupada: ${placa.tarefa || ""}` : "livre") : "ainda não disponível aqui"}</dd></div>
        <div><dt>Memória da placa</dt><dd>ainda não disponível</dd></div>
        <div><dt>Processador</dt><dd>nunca: só na placa de vídeo</dd></div>
      </dl>
      <div className="vb-motor-pe" data-fn="vz_motor">
        <button type="button" className="bt bt-pequeno" disabled={!!acao} onClick={() => controlar("load")} title="Põe a voz na placa de vídeo agora">
          <Power className="ico ico-p" aria-hidden="true" />{acao === "load" ? "Carregando…" : "Carregar agora"}
        </button>
        <button type="button" className="bt bt-pequeno" disabled={!!acao} onClick={() => controlar("unload")} title="Descarrega a voz e libera a memória da placa">
          <PowerOff className="ico ico-p" aria-hidden="true" />{acao === "unload" ? "Liberando…" : "Liberar a placa"}
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled={lendo} onClick={ler}>
          <RefreshCw className="ico ico-p" aria-hidden="true" />{lendo ? "Verificando…" : "Verificar serviço"}
        </button>
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">
          <ScrollText className="ico ico-p" aria-hidden="true" />Ver log <span className="selo selo-breve">em breve</span>
        </button>
      </div>
      <p className="vb-servico" role="status">
        <span className={m && m.erro ? "ponto atraso" : "ponto"} aria-hidden="true" />
        {!m ? "Verificando o serviço…" : m.erro ? `Serviço sem resposta: ${m.erro}` : `Serviço respondendo · verificado às ${quando}`}
      </p>
    </section>
  );
}

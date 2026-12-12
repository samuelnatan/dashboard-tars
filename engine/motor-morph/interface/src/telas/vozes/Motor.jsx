// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { lerMotor, mandarMotor, motorCarregado } from "./dados.js";

// motor de voz dentro do MOTOR MORPH: carregar na placa ou liberar a memória dela quando não estiver narrando
export default function Motor() {
  const avisar = useAvisar();
  const [m, setM] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const ler = useCallback(() => lerMotor().then(setM).catch(e => setM({ erro: e.message })), []);
  useEffect(() => { ler(); }, [ler]);
  const carregado = motorCarregado(m);
  const texto = !m ? "Motor de voz do MOTOR MORPH · conferindo…" : m.erro ? "Motor de voz do MOTOR MORPH · desligado" : carregado ? "Motor de voz do MOTOR MORPH · carregado na placa" : "Motor de voz do MOTOR MORPH · pronto (fora da placa)";
  const mandar = async () => {
    setOcupado(true);
    try { await mandarMotor(carregado ? "unload" : "load"); await ler(); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setOcupado(false); }
  };
  return (
    <>
      <span className={carregado ? "selo selo-ok selo-motor" : "selo selo-motor"} role="status" data-fn="vz_motor"
        title="Dentro do MOTOR MORPH, não precisa de outro programa aberto. Nunca usa o processador: só a placa de vídeo.">
        <span className={carregado ? "ponto" : "ponto lilas"} /><span>{texto}</span>
      </span>
      {m && m.erro && (
        <span className="erro-carga" role="alert">
          <span className="texto-p">Não deu para ler o motor: {m.erro}</span>
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={ler}>Tentar de novo</button>
        </span>
      )}
      <button type="button" className="bt bt-pequeno" onClick={mandar} disabled={ocupado || !m} data-fn="vz_motor"
        title={carregado ? "Libera a memória da placa quando não estiver narrando" : "Carrega o motor de voz na placa de vídeo"}>
        <Cpu className="ico ico-p" /><span>{ocupado ? "Um momento…" : carregado ? "Liberar a placa" : "Carregar agora"}</span>
      </button>
    </>
  );
}

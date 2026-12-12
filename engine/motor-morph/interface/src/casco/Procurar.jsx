// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import JanelaProcurar from "./procurar/JanelaProcurar.jsx";
import "../estilo/conversa-nova.css";

// Procurar tudo: abre com Ctrl K (ou Cmd K) e pelo evento de janela "motor_morph:procurar" (o botão da barra)
export default function Procurar({ fila, ir }) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const tecla = ev => {
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === "k") { ev.preventDefault(); setAberto(true); }
    };
    const abrir = () => setAberto(true);
    document.addEventListener("keydown", tecla);
    window.addEventListener("motor_morph:procurar", abrir);
    return () => { document.removeEventListener("keydown", tecla); window.removeEventListener("motor_morph:procurar", abrir); };
  }, []);
  return (
    <AnimatePresence>
      {aberto && <JanelaProcurar key="procurar" fila={fila} ir={ir} aoFechar={() => setAberto(false)} />}
    </AnimatePresence>
  );
}

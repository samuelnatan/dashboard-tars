// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Cog, Check, CircleAlert, Hammer, Lock, X } from "lucide-react";
import { palavraDoEstado } from "./comum.js";

// PNG de 15x11 feitos por código (pasta elenco/), quando já foram entregues; sem eles o mesmo sinal sai como ícone.
// A forma é o que diz o estado (engrenagem, "!", marca de certo, "x", cadeado); a cor só reforça.
const PNG = import.meta.glob("./elenco/sinal-*.png", { eager: true, query: "?url", import: "default" });
const arquivo = nome => PNG[`./elenco/sinal-${nome}.png`];

// pausa de desenho próprio: anel com duas barras grossas (o ícone de duas linhas finas parecia "00")
const Pausa = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <rect x="7.8" y="7.5" width="3.6" height="9" rx="0.8" fill="currentColor" stroke="none" />
    <rect x="12.6" y="7.5" width="3.6" height="9" rx="0.8" fill="currentColor" stroke="none" />
  </svg>
);

const SINAIS = {
  trabalhando: { png: "trabalhando", Icone: Cog },
  esperando: { png: "esperando", Icone: CircleAlert },
  concluida: { png: "concluida", Icone: Check },
  erro: { png: "erro", Icone: X },
  pendencia: { png: "pendencia", Icone: Lock },
  parada: { png: null, Icone: Pausa },
  obras: { png: "obras", Icone: Hammer },
};

// decorativo: a palavra do estado já está escrita ao lado, então o sinal não repete para o leitor de tela
export default function Sinal({ estado, decorativo = false }) {
  const s = SINAIS[estado] || SINAIS.parada;
  const texto = estado === "obras" ? "Em obras" : palavraDoEstado(estado);
  const src = s.png && arquivo(s.png);
  if (src) return <img className={`ci-sinal ci-sinal-${estado}`} src={src} alt={decorativo ? "" : texto} aria-hidden={decorativo || undefined} />;
  const { Icone } = s;
  return (
    <span className={`ci-sinal ci-sinal-${estado}`} role={decorativo ? undefined : "img"} aria-label={decorativo ? undefined : texto} aria-hidden={decorativo || undefined}>
      <Icone className="ico ico-p" aria-hidden="true" />
    </span>
  );
}

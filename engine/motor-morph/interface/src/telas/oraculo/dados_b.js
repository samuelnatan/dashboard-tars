// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Activity, Bold, Clock, Eye, Heading, Highlighter, Italic, Link, List, Underline, User } from "lucide-react";

// Tabelas fixas das telas Notas e Cofre, Rotinas e Análise (o mapa do Oráculo): só rótulos do desenho, nenhum dado de canal.
// O MOTOR MORPH não lê os dados do Oráculo; a única chamada ao servidor destas telas é a de abrir o Oráculo (comum.js).

export const FORMATAR = [
  { t: "Negrito", Ico: Bold },
  { t: "Itálico", Ico: Italic },
  { t: "Sublinhado", Ico: Underline },
  { sep: "s1" },
  { t: "Virar título", Ico: Heading },
  { t: "Lista", Ico: List },
  { sep: "s2" },
  { t: "Ligar a outra nota", Ico: Link },
  { t: "Marcar", Ico: Highlighter },
];

export const DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

export const CAPRICHO = ["Rápido", "Padrão", "Mais caprichado"];

export const AVISOS_ROTINA = [
  "O roteiro ficar pronto (eu reviso antes de narrar)",
  "Os conteúdos em aberto do canal acabarem",
  "Algo der errado na pesquisa, narração ou montagem",
  "Chegar no limite de uso do dia",
  "O vídeo ficar pronto para publicar",
  "Pedir o meu OK antes da placa",
];
export const AVISO_FIM = "Avisar quando terminar (aviso do computador: pronto, falhou ou parou)";

export const PERIODOS = ["7 dias", "28 dias", "90 dias"];
export const ORDENS = ["Mais vistos", "Melhor retenção", "Mais cliques (CTR)"];

export const METRICAS = [
  { rotulo: "Visualizações", Ico: Eye },
  { rotulo: "Inscritos ganhos", Ico: User },
  { rotulo: "Tempo assistido", Ico: Clock },
  { rotulo: "Retenção média", Ico: Activity },
];

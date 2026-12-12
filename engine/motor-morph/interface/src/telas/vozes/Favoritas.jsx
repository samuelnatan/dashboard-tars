// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import Biblioteca from "./Biblioteca.jsx";
import "../../estilo/vozes-biblioteca.css";

// /voz/favoritas é a mesma biblioteca só com as marcadas (como na tela atual)
export default function Favoritas(props) {
  return <Biblioteca {...props} favoritas />;
}

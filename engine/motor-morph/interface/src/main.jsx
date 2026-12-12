// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./estilo/base-v2.css";
import "./estilo/conversa.css";
import "./estilo/extra.css";
import App from "./App.jsx";

createRoot(document.getElementById("raiz")).render(
  <StrictMode>
    <App />
  </StrictMode>
);

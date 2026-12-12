// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Palette } from "lucide-react";
import "../../estilo/estilos-extras.css";
import { hrefDe } from "../../rota.js";
import Topo from "./Topo.jsx";
import ImportarCorpo from "./ImportarCorpo.jsx";

// a tela abre sem janela nenhuma: importar é sempre um botão explícito
export default function Importar() {
  return (
    <div className="ek-tela">
      <Topo migalha="⚡ Importar estilo" titulo="Importar estilo" chave="motor_morph.faixa.estilos-importar"
        subtitulo="Instale um estilo que saiu do Kit de estilo (Criar estilo) ou que alguém compartilhou com você."
        faixa="traz um pacote de estilo para o MOTOR MORPH, confere o que tem dentro e só instala se estiver tudo certo. A prévia do estilo se grava depois, pela ficha dele.">
        <a href={hrefDe("/estilos/kit")} className="bt"><Palette className="ico" />Kit de estilo</a>
      </Topo>
      <ImportarCorpo />
    </div>
  );
}

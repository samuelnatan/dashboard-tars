// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Archive, CircleCheck, Copy, Folder, FolderPlus, HardDrive, Info, Pencil, Trash2 } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { Cab, Entra, Ponte } from "./pecas.jsx";

// a lista dos vídeos e as ações de cada um moram na tela Projetos; daqui cada ação abre lá
export default function Projetos() {
  const lugar = hrefDe("/projetos");
  return (
    <>
      <Cab id="aj-t-projetos" titulo="Projetos e pastas" desc="Abra, renomeie, mova, arquive ou feche seus vídeos.">
        <a className="bt bt-pequeno" href={lugar} data-fn="aj_projetos"><FolderPlus className="ico ico-p" aria-hidden="true" />Nova pasta</a>
      </Cab>

      <Entra i={0} className="cartao">
        <div className="cartao-cab"><span className="rotulo">Projetos</span></div>
        <p className="aj-opcao-desc">A lista dos seus vídeos fica na tela Projetos. Cada ação abaixo abre lá, já no lugar certo da lista.</p>
        <Ponte ico={Folder} titulo="Abrir, renomear e pôr numa pasta" desc="Pastas só organizam (um canal, uma série). Cada vídeo continua com a própria conversa."
          href={lugar} rotulo="Abrir Projetos" data-fn="aj_projetos" />
        <Ponte ico={Archive} titulo="Arquivar e desarquivar" desc="Tira da lista de ativos sem apagar nada. No ⋯ de cada vídeo; os arquivados ficam no botão Arquivados, no alto da tela Projetos."
          href={lugar} rotulo="Arquivar em Projetos" data-fn="aj_arquivar_projeto" />
        <Ponte ico={Copy} titulo="Duplicar configurações" desc="Cria outro projeto com as mesmas escolhas, sem copiar arquivos e resultados. Fica no ⋯ de cada vídeo."
          href={lugar} rotulo="Duplicar em Projetos" data-fn="aj_duplicar_projeto" />
        <Ponte ico={HardDrive} titulo="Limpar render" desc="Apaga de vez o render e a montagem (as cenas gravadas). O vídeo final, a voz, a mídia baixada e o roteiro ficam."
          href={lugar} rotulo="Limpar em Projetos" />
        <Ponte ico={CircleCheck} titulo="Aprovado, fechar" desc="Fica só a exportação completa; o resto é apagado de vez (não passa pela Lixeira)."
          href={lugar} rotulo="Fechar em Projetos" data-fn="aj_aprovado_fechar" />
        <Ponte ico={Trash2} titulo="Excluir o vídeo (vai para a Lixeira)" desc="Para confirmar, você escreve “deletar”. Dá para recuperar pela Lixeira enquanto ela não for esvaziada."
          href={lugar} rotulo="Excluir em Projetos" data-fn="aj_projetos" />
        <p className="aj-aviso"><Info className="ico ico-p" aria-hidden="true" /><span>A produção não apaga nada sozinha. Para liberar espaço de um vídeo pronto, use Limpar render.</span></p>
      </Entra>

      <Entra i={1} className="cartao">
        <span className="rotulo">Pastas</span>
        <Ponte ico={Pencil} titulo="Renomear pasta" desc="O nome novo vale para todos os vídeos dela."
          href={lugar} rotulo="Renomear em Projetos" data-fn="aj_projetos" />
        <Ponte ico={Folder} titulo="Apagar pasta" desc="Os vídeos ficam, só saem da pasta. Pasta vazia: mova vídeos para cá pela lista."
          href={lugar} rotulo="Apagar em Projetos" data-fn="aj_projetos" />
        <div className="aj-cartao-pe">
          <span className="texto-p">Para pôr um vídeo numa pasta, use a lista de Projetos.</span>
        </div>
      </Entra>
    </>
  );
}

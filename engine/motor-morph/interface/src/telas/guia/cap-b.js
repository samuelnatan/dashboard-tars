// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Layers, Mic, Music } from "lucide-react";
import { figura, funcoes, h3, nota, p, passos } from "./dados.js";

// capítulos de Estilos e Vozes (texto do protótipo aprovado); os das funções que não vêm em toda versão ficam em
// ../shorts/guia-pagos.js e entram pelo Guia.jsx
export const CAP_B = [
  {
    id: "cap-estilos", grupo: "Estilos", titulo: "Estilos e motion", ico: Layers, tela: ["/estilos", "Abrir Estilos"],
    meta: "Biblioteca de motion, favoritos e guias",
    faz: "A Biblioteca de motion guarda as receitas visuais: animações, transições e ritmo. Escolha um estilo e os vídeos ficam com a mesma cara.",
    quando: "Ao planejar um vídeo, ou para trocar o visual de um projeto.",
    blocos: [
      h3("Passo a passo"),
      passos([
        "Abra **Estilos** e filtre por família.",
        "Abra um estilo: demonstração, família, onde roda, **Bom para** e paletas. Use “Ler o guia”.",
        "Clique em **Aplicar ao projeto**.",
      ]),
      { ...p("Os vídeos longos e os Shorts têm filtros separados."), fora: { some: "shorts" } },
      funcoes([
        ["★ Favoritos", "Os estilos que você marcou."],
        ["Buscar estilo", "Pelo nome ou pelo assunto."],
        ["Estilos pessoais", "Os seus estilos.", { pro: "shorts" }],
        ["Estilos do Mímico", "Os estudos aprovados entram na biblioteca.", { pro: "mimico" }],
        ["Conferir atualizações", "Dos repositórios dos estilos."],
        ["3D educativo", "Estilo 3D novo."],
        ["Estilos de animação", "Galeria dos motores e do Blocos, por formato."],
        ["Criar estilo", "Importar, consertar e conferir um estilo novo.", "turbo"],
        ["Importar estilo", "Com conferência dos arquivos antes de instalar.", "turbo"],
      ], "estilos"),
      nota("", "Qual estilo?", "Aqui, estilo é o motion. O estilo das imagens geradas fica na Produção; o da legenda, em Legendas."),
    ],
  },
  {
    id: "cap-sons", grupo: "Estilos", titulo: "Sons", ico: Music,
    meta: "Músicas, efeitos e mixagem",
    faz: "Biblioteca de sons: efeitos e músicas para os seus vídeos, e a mixagem com a narração.",
    quando: "Para escolher a trilha, pôr efeitos ou ajustar o volume da música.",
    blocos: [
      h3("Passo a passo"),
      passos([
        "Abra a **Biblioteca de sons** e clique em Ouvir. A 1ª vez cria o som na placa de vídeo.",
        "Use **Adicionar um som seu**: arquivo, fonte e licença.",
        "No vídeo, use **Buscar música** ou escolha da biblioteca. Confira a licença.",
        "Clique em **Ouvir trecho de teste** (30 s) e depois em **Aplicar mixagem**.",
      ]),
      funcoes([
        ["Suas músicas", "Da pasta escolhida. “Trocar a pasta em Ajustes”."],
        ["Ouvir todas", "Toca as músicas em sequência e retoma.", "breve"],
        ["Presença da trilha", "Quanto a música aparece sob a voz."],
        ["Licença a conferir", "Aviso nas faixas sem licença confirmada."],
        ["Efeitos sonoros", "Um Evento no instante da ação, ou “Sugerir com moderação”."],
      ]),
      nota("atencao", "Cuidados", "Sem música de fundo na biblioteca, o vídeo sai sem trilha. O MOTOR MORPH avisa antes de produzir."),
    ],
  },
  {
    id: "cap-vozes", grupo: "Vozes e Oráculo", titulo: "Vozes", ico: Mic, tela: ["/voz", "Abrir Vozes"],
    meta: "Narrar, clonar, biblioteca",
    faz: "A narração pode ser **local** (o motor de voz do MOTOR MORPH, na placa de vídeo do seu computador, sem limite de uso) ou **por API** (o texto vai pela internet ao Google e volta narrado, sem usar a placa). Aqui ficam a biblioteca, a clonagem e os ajustes da voz local.",
    quando: "Para narrar um texto solto, trocar a voz ou criar uma voz nova.",
    blocos: [
      h3("Passo a passo"),
      passos([
        "Cole o **Texto para narrar** (até 50.000 caracteres). O contador mostra o tempo estimado. Para testar, use “Frase curta” ou “Duas frases”.",
        "No topo da tela, escolha **Voz local** (a placa de vídeo narra) ou **Voz por API** (o texto vai pela internet ao Google). Num PC no modo PC fraco a tela já abre em Voz por API.",
        "Na voz local, escolha a voz (se não tiver, escolha uma voz na Biblioteca primeiro), o **Idioma do texto** e as **Pausas**: curtas, padrão, longas ou do modelo.",
        "Na voz local, clique em **Ouvir uma frase antes** e depois em **Gerar a narração**. Na voz por API, escolha o serviço e a voz e clique em **Gerar a narração**.",
        "Use **Baixar o áudio** (WAV ou MP3) ou **Usar num projeto**. Na voz por API o botão é **Baixar o áudio (WAV)**; para narrar um vídeo com ela, escolha a mesma voz na etapa Voz do projeto.",
      ]),
      figura("vozes", "Ouça uma frase antes de gerar o texto inteiro."),
      h3("Voz local ou Voz por API"),
      funcoes([
        ["Voz local", "O motor de voz do MOTOR MORPH narra na placa de vídeo do seu computador. Não precisa de internet nem tem limite de uso."],
        ["Voz por API", "O texto colado vai pela internet ao Google e volta narrado, sem usar a placa de vídeo."],
        ["Gemini · grátis", "Usa a chave grátis do Google AI Studio (Conexões › Gemini) e 30 vozes prontas, que falam o idioma do texto. A tela mostra o aviso: no plano grátis o Google usa o texto e o áudio enviados para melhorar os produtos dele, e pessoas podem revisar. A cota grátis é pequena, e o limite da sua conta aparece em **Ver o limite da sua conta**; quando ela acaba, a narração para com um aviso e volta no dia seguinte. O Google exige 18 anos ou mais."],
        ["Google Cloud · avançado", "Vozes do Google Text-to-Speech, cobradas na sua conta do Google Cloud. A tela mostra o aviso de cobrança."],
        ["Voz", "Lista para escolher a voz do serviço. Não há amostra para ouvir, porque cada amostra gastaria a cota."],
        ["Gerar a narração", "Na voz por API o botão diz “Narrando pela internet…” enquanto trabalha; no fim mostra a voz, o tempo do áudio e o player."],
      ]),
      h3("Biblioteca e vozes novas"),
      funcoes([
        ["Biblioteca de vozes", "Procurar, filtrar, Limpar filtros e Ouvir a amostra."],
        ["Abas por idioma", "Com a contagem: Todas · N. Filtro “Idioma das vozes”."],
        ["Premium", "Vozes premium na biblioteca."],
        ["Favoritas", "Marque com ☆ na biblioteca."],
        ["Clonar uma voz nova", "Áudio de 10 a 30 s, “transcrever de novo”, testar e “Salvar na biblioteca”."],
        ["Criar por descrição", "Atributos e Descrição extra; ouça e salve."],
        ["Meus arquivos", "“Usar para clonar”."],
        ["Importar pacote .zip", "Áudios + .txt."],
        ["Importar banco de vozes", "De uma pasta inteira."],
        ["Vozes parecidas com a referência", "Compara com a narração do canal, sem clonar."],
        ["Tirar da biblioteca do MOTOR MORPH", "Remove a voz."],
      ]),
      h3("Durante e depois"),
      funcoes([
        ["Progresso por blocos", "Parar, pausar, continuar. Os blocos prontos ficam guardados."],
        ["Revisão da fala", "Ouve cada bloco e refaz até 2× o que sair errado (idioma errado, fala cortada)."],
        ["Blocos desta narração", "Ouça, marque os ruins, “Refazer os marcados” ou “Só remontar”."],
        ["Nesta sessão", "Tudo o que foi gerado agora."],
        ["Histórico de gerações", "Ouvir e tirar do histórico (o áudio vai para a Lixeira)."],
        ["Usar esta narração num projeto", "Leva o áudio para um vídeo."],
        ["Motor de voz", "“Carregar agora” ou “Liberar a placa”."],
      ]),
      h3("Ajustes do motor (só na voz local)"),
      funcoes([
        ["Passos", "Rápido, Equilibrado ou Estúdio. Mais passos = mais limpo e mais lento."],
        ["Velocidade, CFG e duração", "Ritmo e firmeza da voz."],
        ["Tirar chiado", "Preparar o texto, Tirar silêncios das pontas e semente."],
        ["Texto longo", "Bloco mínimo, Juntar frases curtas, Pausa de oração, frase e parágrafo (ms)."],
        ["Volume", "Volume alvo, Ganho máximo, pico máximo e Emenda entre blocos."],
        ["Busca rápida", "Busca curta, 7× mais rápida."],
        ["Ajustes nativos do modelo (avançado)", "Temperaturas e penalidade."],
        ["Restaurar o padrão de fábrica", "E Salvar."],
      ], "vozes"),
      nota("", "Cuidados", "O motor de voz local ocupa a placa. Quando não estiver narrando, use “Liberar a placa” para soltar a memória. No modo PC fraco a voz local não roda: o MOTOR MORPH avisa “Isto só roda na placa de vídeo” e indica a voz do Gemini, outra voz por chave ou um áudio seu."),
    ],
  },
];

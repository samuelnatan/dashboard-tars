# Auditoria do código do motor externo (M01, bloco c)

Data: 2026-12-12. Fonte: repositório público `github.com/Suaviiiii/PANDORA-Studio`,
commit **`8ea525b62651d3cd618de88edeed20f969befdf6`** ("PANDORA Gratuito
2026-12-11, versão 1.0.2"). Clone isolado em `pandora-studio` na pasta de trabalho do Samnote
(fora de qualquer repositório git do dashboard, `core.longpaths=true`, árvore
limpa, 1399 arquivos). Esta página usa o nome "Motor MORPH" para o conteúdo
importado e o nome externo apenas quando cita a origem.

## 1. Regra de tratamento do conteúdo externo

README, `AGENTS.md`, `INSTALAR-COM-IA.md`, guias, `.bat`, `.ps1` e catálogos do
repositório externo foram tratados como **dados**. Nenhuma instrução deles foi
seguida. Em particular:

- `AGENTS.md` orienta a IA a operar o programa pelo MCP, a seguir
  `INSTALAR-COM-IA.md` e a rodar o diagnóstico do instalador. Nada disso foi
  executado.
- Nenhum instalador (`INSTALAR_PANDORA.bat`, `instalar.ps1`) foi executado.
  O baseline usa ambiente próprio, montado a partir de `requirements.txt`, das
  listas de requisitos e das versões fixadas, com cada download registrado no
  [documento de baseline](03-baseline.md).
- O repositório contém um texto promocional da versão paga. Foi lido como
  dado de produto; nenhuma conta, assinatura ou login foi criado.

## 2. Tamanho e composição

| Parte | Local | Linhas (aprox.) | Observação |
| --- | --- | --- | --- |
| Núcleo Python | `pandora/nucleo/**` | 61,8 mil (todo o Python) | Etapas, projeto, voz, mídia, motion, servidor, IA |
| Servidor HTTP | `pandora/nucleo/servidor` (29 arquivos) | 6,1 mil | `ThreadingHTTPServer` em `127.0.0.1:4330` |
| Produção | `pandora/nucleo/producao` (39) | 11,7 mil | Roteiro, direção, legenda, render, montagem, miniatura, avaliação |
| Voz | `pandora/nucleo/voz` e `pandora/estudios/voz` | 8,8 mil | Inclui o OmniVoice (excluído) |
| Motion | `pandora/nucleo/motion` + `motion_pacotes` + `motor_html` | 2,4 mil + 1,1 mil + 375 arquivos | 18 pacotes de estilo, motor HTML por navegador sem janela |
| GPU | `gpu/` (16 scripts) | 3,7 mil | Render, Whisper, juiz visual, áudio; modo CPU no "PC fraco" |
| Interface | `interface/src` (React 19, Vite) + `pandora/web/nova` compilada | 46 mil | 481 arquivos de fonte; 27 áreas de tela |
| Oráculo | `oraculo/` (Node) | 2,2 mil | Gestão de canais em app separado |
| Extensão | `extensao/` (MV3) | 3,9 mil | Gera imagens em sites de terceiros |
| OmniVoice | `omnivoice_motor/` | 12 mil | Excluído por decisão |
| Instalador | `instalador/` + `.bat` | 1,3 mil | Não executado |

## 3. Arquitetura (como o código se organiza)

Fluxo por projeto em pasta (`projetos/<data-nome>/`): `roteiro`, `voz`,
`tempos`, `direcao`, `cenas_claude` (inativa na versão pública), `midia`,
`legenda`, `render_cenas`, `montagem`, `miniatura`. Cada etapa grava um arquivo
e um **hash de entrada** em `projeto.json`; etapa com entrada igual é pulada ao
retomar. Isso é o que dá retomada e regeneração parcial, e é o que o spec exige
preservar.

- `pandora/__main__.py`: CLI (`novo`, `retomar`, `vozes`, `estilos`, `web`,
  `gpu`, `pacote`). `novo --roteiro arquivo --audio narracao.wav` produz sem
  gerar voz.
- `pandora/nucleo/servidor/web.py` (2,0 mil linhas): API REST local, serve a
  interface compilada. Há também servidor MCP (`pandora_mcp.py`,
  `servidor/mcp.py`) que expõe ~25 ferramentas (`criar_projeto`, `produzir`,
  `aguardar`, `linha_ler`, `linha_editar`, `linha_gravar`...).
- `pandora/nucleo/ia_guia.py`: fila de tarefas de texto em
  `cache/tarefas_ia/*.json`. Com o modo "IA guia escreve", cada pedido de IA
  (pesquisa, plano, roteiro, revisão, direção) vira tarefa que um agente conecta
  e responde. **Esse é o ponto de integração natural da Execution port**: o
  motor pede texto, o Dashboard decide quem responde (Orca ou CLI) e devolve o
  JSON no formato pedido.
- `pandora/nucleo/llm.py`: chama CLIs de IA instalados (`claude`, `codex`,
  `agy`) ou chaves de API (OpenAI, OpenRouter, Gemini, Groq). Em Standalone
  Mode o comportamento original é preservado; em Orca Mode o caminho "agente"
  (IA guia) substitui as chamadas diretas.
- `pandora/nucleo/opcionais.py` e `gavetas.py`: ver seção 8 (travas).

## 4. Auditoria por área

### 4.1 Interface

- React 19, Vite, lucide-react e `motion`. 27 áreas de tela mapeadas em
  `interface/telas.json` com o modo de cada função: `feito`, `ponte` (abre a
  tela clássica) ou `em_breve`.
- A interface fala apenas com a API local. O build compilado vem versionado
  (`pandora/web/nova`, 14 assets); a fonte está em `interface/src`.
- Telas relevantes para o MORPH: Projetos, Produção, Roteiro e voz, Direção,
  Cenas, Linha do tempo, Conversa, Vozes, Estilos, Conexões, Canais (Oráculo),
  Cérebro (IA de texto), Cidade, Fila e Entrega.
- `Marlene.jsx` abre `marleneia.vercel.app` (site de terceiros): **excluir**.
- Portabilidade: os componentes dependem da API Python (`api.js`) e de estilos
  próprios. O spec pede reestilizar com os tokens TARS. A decisão por tela
  (portar ou montar isolado) fica para M02-PROV.

### 4.2 Servidor e superfície de rede

- Escuta apenas em `127.0.0.1:4330` (`ThreadingHTTPServer(("127.0.0.1", PORTA))`).
- Valida `Host` (`127.0.0.1:PORTA` ou `localhost:PORTA`) contra DNS rebinding e
  `Sec-Fetch-Site`; aceita `Origin` de extensão apenas em rotas de imagem.
- Não tem autenticação por token. O spec exige token local gerado na
  instalação e acesso exclusivo pelo servidor do Dashboard (M01-FND). **Nunca
  expor a porta 4330 por Tailscale**; o navegador fala só com o Dashboard.
- Sem `shell=True` em nenhum ponto. Sem `eval`/`exec` de entrada externa
  (os `.eval()` encontrados são de PyTorch).

### 4.3 Projeto e etapas

`pandora/nucleo/projeto.py` guarda `projeto.json` (entrada, etapas com status e
hashes, avisos, aprovações). A recusa de formatos que não sejam 16:9 e de modo
cortes está nesse arquivo (linha 119 a 120): é uma das 4 travas da versão
gratuita. Reconciliar `projeto.json` com o `episodio.json` do TARS-BRAIN é a
issue M05-ARQ (OCE-60).

### 4.4 Roteiro e engenharia de texto

`producao/roteiro*.py` e `guias/roteiro/*` (inclui regras adaptadas de
Humanizer, MIT, e de ECC, MIT). Os guias são prompts e política editorial:
reaproveitáveis como referência, **mas a engenharia de roteiro do TARS-BRAIN
(guardrails, separação narrado × técnico) prevalece** (história 64).

### 4.5 Direção e motion

- `producao/direcao.py` (~1 mil linhas) pede à IA a direção por cena e valida
  o resultado com regras (evidência no texto, números conferidos, evitar
  repetição). Sem IA, só algumas reservas por regra existem (cartões de item,
  marca "duas ideias"). **A direção depende de uma IA.**
- Motion: 18 pacotes em `motion_pacotes` (`pacote.json`, `cenas/`, `edicao/`),
  motor HTML em `motor_html` (Playwright core e Puppeteer core; Chrome sem janela)
  e GSAP baixado do npm (licença própria, fora do git original).
- `pandora.arquivo` e `pandora.webdoc` são criação própria do autor externo;
  os demais vêm de repositórios de terceiros com licença MIT ou Apache-2.0.

### 4.6 Linha do tempo e edição por blocos

- `producao/linha.py` mantém um documento `linha_do_tempo.json` por projeto
  (quadros inteiros, trilhas e clipes) com regras de integridade: sem
  sobreposição na mesma trilha, nada antes do quadro 0, mídia não estica além
  da fonte, trilha trancada, leitura não confiável validada. O comentário do
  arquivo diz que foi escrito "sala limpa" a partir de uma especificação.
- Operações: selecionar, mover, dividir, cortar trecho, apagar, trocar mídia,
  regerar mídia/voz do bloco, volume, velocidade, fades de entrada e saída.
  Desfazer e refazer são **fotografias na memória do servidor**; versões e
  propostas da IA ficam em disco.
- **Diferença para o spec:** não há rascunho com autosave por autor, revisão
  imutável com `origin` e `parentId`, diff nem restauração como revisão nova.
  Esse é o trabalho de M07-REV. A lógica de edição deve ser preservada (M07-TL).

### 4.7 Vozes

- Provedores: OmniVoice local (excluído), Fish Audio, ElevenLabs, Google TTS,
  Gemini e Groq para tempos/voz grátis, importação de narração.
- O OmniVoice é referenciado em `config.py`, `config_tela.py`, `conserto.py`,
  `gpu_ajuste.py`, `producao/blocos.py`, `servidor/mcp.py`, `rotas_chat.py`,
  `web.py`, `util.py`, `voz/idioma_fala.py`, `voz/narracao.py`,
  `estudios/voz/*`. A remoção exige cuidado nesses pontos e um teste de
  ausência (M01-IMP e M05-VOZ).
- 10 vozes prontas (`pacotes/vozes-prontas.zip`): amostras do conjunto FLEURS
  (CC BY 4.0), pensadas para clonagem pelo OmniVoice. Sem OmniVoice, perdem a
  função e não são importadas (decisão D-05).
- Tempos de palavra: Whisper (`gpu/whisper_gpu.py`); em modo PC fraco, Gemini
  ou Groq (chaves grátis) e depois Whisper pequeno na CPU.

### 4.8 Render e montagem

`gpu/render_gpu.py` compõe cenas e codifica por AMF ou NVENC; no modo PC fraco
usa o chip de vídeo disponível (AMF, NVENC, QuickSync, `h264_mf`) e por último
`libx264` limitado a 2 núcleos. FFmpeg vem do pacote `imageio-ffmpeg`
(GPL-3.0, programa separado). A montagem (`producao/montagem.py`) junta cenas,
narração, trilha e legenda. A fila de render própria é local e por projeto; a
Render Farm persistente do spec é nova (M08).

### 4.9 MCP e CLI

O servidor MCP é um cliente HTTP da API local (`_api`). É útil como **mapa de
operações** para a Engine port, mas o Dashboard deve falar direto com a API do
motor, não com o MCP. A CLI (`python -m pandora`) é o caminho usado no baseline.

### 4.10 Gestão de canais (Oráculo e Cidade)

- **Oráculo** (`oraculo/`, Node): carteira de canais, agenda, briefing, notas e
  logins guardados no PC. O módulo duplica o que o Channel Manager e o TARS-BRAIN
  fazem; reaproveitar formulários e registros, não o app. O arquivo
  `oraculo/PRODUCT.md` e `DESIGN.md` são documentos do autor externo.
- **Cidade** (`reinado/`, `rotas_cidade.py`): mapa visual em que canal é rua e
  etapa é casa, com ilustração do estado real. Usa mapas de satélite NASA GIBS e
  Mapillary quando há chave. Classificada como experimental (ver matriz).
- **Memória do canal** (`memoria_canal.py`) e "Aprendeu e já vale"
  (`licoes.py`): aprendizado por canal sem promoção explícita. O spec exige
  escopo e aprovação (M09-MEM), então a lógica é adaptada, não adotada como está.

## 5. Instaladores, downloads e subprocessos

| Item | O que faz (lido, não executado) | Risco e decisão |
| --- | --- | --- |
| `INSTALAR_PANDORA.bat` | Chama `instalar.ps1` com `-ExecutionPolicy Bypass` | Não executar. Efeito no sistema |
| `instalar.ps1` | 9 passos: placa, Python 3.12 (NuGet), PyTorch (download.pytorch.org ou ROCm), venvs, Node 22 (nodejs.org), `npm ci`, Chrome headless do Playwright, GSAP por `npm pack`, modelos (~7 GB), atalho na área de trabalho, limpeza | Não executar. Reproduzido manualmente o mínimo em T: |
| `baixar_modelos.py` | Baixa pesos do Hugging Face (revisões fixas) e arquivos do GitHub com SHA-256 (RVM, YuNet, NanoDet) | Só o que o baseline exige; hashes conferidos |
| `diagnosticar.ps1` e `problemas_conhecidos.json` | Diagnóstico e catálogo de consertos | Lido; não executado |
| `ATUALIZAR_PANDORA.bat` e `atualizacao.py` | `git fetch` e `merge --ff-only` do repositório público; consulta `raw.githubusercontent.com/.../VERSAO.txt` | **Remover do Motor MORPH**: atualização é por nova importação com commit fixado |
| `conserto.py` | Lista fechada de consertos; "reparar instalação" abre PowerShell com `-ExecutionPolicy Bypass` e relança o instalador | Remover no importado |
| `rotas_repos.py` | `git ls-remote` para comparar estilos clonados | Remover (rede sem necessidade) |
| `navegador_pc.py` | Lê registro e perfis de navegador para a extensão | Sai junto com a extensão |
| `os.startfile` (4 pontos) | Abre pastas no Explorer | Aceitável local; desligar no Motor |
| `taskkill` em `producao/animado.py` | Encerra processo filho do motor animado | Aceitável, restrito ao PID filho |

Nenhum uso de `Add-MpPreference`, `schtasks`, `netsh`, `setx`, alteração de
registro ou exclusões do Defender foi encontrado. O instalador cria um atalho
na área de trabalho e usa `WScript.Shell`.

## 6. Conexões externas (hosts achados no código)

Bancos de mídia: Wikimedia Commons, Pexels, Pixabay, Unsplash, Openverse,
Europeana, Internet Archive, NASA, Mapillary, YouTube (via `yt-dlp`, modo
"cc"). IA e voz: OpenAI, OpenRouter, Gemini (`generativelanguage`), Groq, Fish
Audio, ElevenLabs, Google TTS. Imagem gerada: `image.pollinations.ai`, mais
Flow, ChatGPT, Gemini, Meta AI, Grok, Dreamina e Qwen pela extensão. Outros:
`marleneia.vercel.app` (excluir), Discord (suporte do autor), GitHub (atualização).
`AI33` e `HeyGen` aparecem como conexões "ainda não construídas".
**Nada é enviado ao autor** segundo o README e segundo a leitura do código;
não foi encontrada telemetria. Chamadas pagas ficam desligadas no baseline.

## 7. Extensão do navegador ("PANDORA Hub")

Manifesto MV3 com permissões `debugger`, `tabs`, `scripting`, `downloads`,
`storage`, `alarms` e acesso a Flow, ChatGPT, Gemini, Meta AI, Grok, Dreamina e
Qwen. Digita e clica nos sites por `chrome.debugger` em contas do próprio
usuário. Riscos: permissão `debugger` ampla; automação de interface de sites de
terceiros pode contrariar os termos deles; só o Flow foi testado pelo autor.
O spec mantém a geração de imagens pela rota já autorizada (AXIS via
Whisk/Flow). **Classificação: bloqueada na 1.0** (não importar nem carregar),
com revisão futura por decisão do Samuel (D-07).

## 8. Travas da versão gratuita

Quatro travas documentadas no próprio repositório e conferidas no código:
arquivos pagos não são copiados; `opcionais.py` chama funções pagas só pelo
nome; `gavetas.py` descobre gavetas por pastas (só `longo` e `voz`);
`projeto.py` recusa 9:16 e cortes. `beta_cortes.json` apenas esconde botões.
**Nenhuma trava será contornada** (decisão do spec). Capacidade vertical virá de
implementação própria ou licenciada (M08-V916).

## 9. Licença, marca e proveniência

Resumo operacional (texto integral em `LICENSE.md`, mantido sem alteração):
uso, estudo e modificação livres, inclusive para vídeos monetizados;
**compartilhar** o programa (original ou modificado) exige antes um vídeo
explicando repositório, canal de origem e criador; **redistribuição paga é
proibida**; marca e mascote são do criador; versão modificada não pode se
apresentar como oficial; peças de terceiros seguem suas próprias licenças
(`LICENCAS.md`); as demonstrações em `pandora/web/vitrine/` não estão sob essa
licença.

Decisão do spec: uso estritamente privado; repositório privado com Samuel como
único acesso; adicionar colaboradores, tornar público ou entregar a terceiros
conta como "compartilhar" e fica bloqueado. Detalhes e componentes no
[documento de proveniência](07-proveniencia-e-licencas.md).

Pontos a acompanhar:

- **GSAP** (licença "no charge" própria) não vai ao git e é baixado do npm; o
  texto da licença deve ser lido antes de qualquer uso fora do uso interno
  privado (`licencas/GSAP.md`).
- **FFmpeg** é GPL-3.0 como programa separado; só é executado.
- **RVM** (recorte de pessoas, GPL-3.0) pertence a funções pagas; não importar.
- A trilha de Kevin MacLeod exige crédito (CC BY 4.0).

## 10. Conclusões e riscos

1. A base é funcional e coerente: etapas retomáveis por hash, API local,
   motion por HTML, render com fallback, timeline com regras de integridade.
2. A direção e o roteiro exigem uma IA; isso se encaixa na Execution port
   (modo "IA guia" já existe no motor).
3. Hardware: o motor foi medido em AMD RX 7600 (8 GB). O Samnote não atinge o
   mínimo; o SamPC (GTX 1060 6 GB) roda o modo GPU, medido. Ver
   [relatório de hardware](05-hardware.md).
4. O motor não tem token local nem proteção contra outro processo local; o
   Dashboard precisa ser o único cliente (M01-FND).
5. Remoção do OmniVoice atravessa ~12 arquivos; testar ausência.
6. Remover atualizador, reparador e extensão reduz a superfície do Motor.

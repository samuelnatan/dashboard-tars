# Matriz de classificação das funcionalidades (M01, bloco e)

Data: 2026-12-12. Base: commit externo `8ea525b` e leitura do código descrita
em [02-auditoria-motor-externo.md](02-auditoria-motor-externo.md). A matriz é
mantida neste arquivo e atualizada a cada milestone (spec, seção de decisões).

## Categorias (as 7 do spec)

| Categoria | Significado |
| --- | --- |
| **Disponível** | Presente na versão pública e utilizável como está |
| **Adaptar** | Preservar o comportamento, trocar identidade visual, integrações ou política |
| **Redundante** | Já existe equivalente melhor no TARS, Dashboard ou TARS-BRAIN |
| **Experimental** | Presente, mas incerto, não prioritário ou não verificado; fora do caminho crítico da 1.0 |
| **Excluída por decisão** | Removida por decisão do Samuel ou do spec |
| **Indisponível na versão pública** | Existe só na versão paga; não vem no código |
| **Bloqueada** | Existe, mas depende de licença, risco, hardware, gasto ou autorização que ainda não há |

A coluna "Baseline" resume a evidência do [baseline](03-baseline.md):
**OK** (rodou no baseline), **n/e** (não exercitado no baseline) ou **bloq.**
(bloqueio registrado).

## 1. Produção de vídeo (16:9)

| ID | Funcionalidade | Onde está | Categoria | Destino | Baseline | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| F01 | Projeto por etapas retomáveis com hash de entrada | `projeto.py`, `__main__.py` | Disponível | OCE-58 | OK | Núcleo da regeneração parcial; preservar |
| F02 | Roteiro: pesquisa, plano, escrita e revisão por IA | `producao/roteiro*.py` | Adaptar | OCE-61 | n/e | Engenharia de roteiro e guardrails do TARS-BRAIN prevalecem |
| F03 | Roteiro pronto fornecido pelo usuário (preservado) | CLI `--roteiro` | Disponível | OCE-58 | OK | Usado no baseline |
| F04 | Roteiros de referência (colar ou link de vídeo com transcrição) | `roteiro_fontes.py`, `yt-dlp` | Experimental | OCE-61 | n/e | Depende de baixar áudio do YouTube; revisar termos antes |
| F05 | Skills e guias de roteiro | `guias/roteiro/*` | Adaptar | OCE-61 | n/e | Humanizer e ECC (MIT); só como referência |
| F06 | Locução importada (wav/mp3) | `voz/narracao.py` | Disponível | OCE-59 | OK | Caminho do baseline |
| F07 | Tempos de palavra (Whisper) | `voz/tempos.py`, `gpu/whisper_gpu.py` | Disponível | OCE-59 | OK | Whisper pequeno: 209 s na CPU do Samnote (PC fraco), 16 s na GPU do SamPC; 74 palavras |
| F08 | Legenda por palavra ou frase, `.srt` | `producao/legenda.py` | Disponível | OCE-58 | OK | Legenda por palavra no vídeo; `.srt` não verificado |
| F09 | Direção de cenas por IA com validação por regras | `producao/direcao.py` | Adaptar | OCE-53 | OK | Respostas pela IA guia (eu mesmo, sem IA paga); regras recusaram bancos fora do tema |
| F10 | Mistura real, gerado e motion (padrão 40/20) | `producao/mistura.py` | Adaptar | OCE-58 | n/e | Configurável por canal e etapa |
| F11 | Mídia: bancos livres (Wikimedia, Pexels, Pixabay, Unsplash, Openverse, Europeana, Archive, NASA) | `midia/bancos.py` | Adaptar | OCE-58 | OK | Wikimedia e Archive; sem chaves (Pixabay/Pexels); limite de 10 buscas por minuto sem contato do canal |
| F12 | Mídia: vídeo do YouTube por `yt-dlp` (modo cc) | `midia/youtube.py` | Experimental | OCE-58 | n/e | Conferir licença por clipe; manter desligado por padrão |
| F13 | Imagens geradas (Pollinations) | `midia/geracao.py` | Experimental | OCE-58 | n/e | Serviço público sem contrato; uso pendente de decisão |
| F14 | Imagens geradas por chave (OpenAI, Gemini) | `midia/geracao.py` | Bloqueada | OCE-55 | n/e | Gasto; sem autorização |
| F15 | Juiz visual (SigLIP 2) e revisor visual por IA | `gpu/juiz_gpu.py`, `revisor_visual.py` | Bloqueada | OCE-69 | bloq. | Samnote não atinge; no SamPC (GTX 1060 6 GB) o juiz rodou, mas o controle de qualidade falhou sem `facenet_pytorch` |
| F16 | Motion: 18 pacotes de estilo (documentário, dados, editorial) | `motion_pacotes/*` | Disponível | OCE-63 | OK | Licenças MIT, Apache-2.0 e próprias |
| F17 | Motor HTML (navegador sem janela, Playwright/Puppeteer) | `motor_html/*` | Disponível | OCE-68 | OK | Render das cenas de motion |
| F18 | "História de palito" (vídeo 100% animado, three.js) | `motores/palito-historia` | Experimental | OCE-63 | n/e | Código incluído "com autorização do dono"; precisa Claude Code; fora do caminho crítico |
| F19 | Render de cenas e codificação (AMF, NVENC, QuickSync, `libx264`) | `gpu/render_gpu.py`, `pc_fraco.py` | Adaptar | OCE-68 | OK | SamPC: 8 cenas em 44 s na GPU; Samnote: render parado esperando RAM (5 GB) no PC fraco |
| F20 | Montagem final com trilha, efeitos e créditos | `producao/montagem.py` | Disponível | OCE-58 | OK | Montagem em 16 s no SamPC; vídeo 42,7 s H.264 + AAC |
| F21 | Trilha e efeitos sonoros, mixagem e prévia de mix | `musica_online.py`, `sons.py` | Adaptar | OCE-58 | n/e | Trilha Kevin MacLeod exige crédito CC BY 4.0 |
| F22 | Miniaturas (capas) com ficha de conferência | `producao/miniatura*.py` | Adaptar | OCE-58 | n/e | Depende de gerador de imagem autorizado |
| F23 | Entrega do canal (descrição, links, pasta) | `entrega_canal.py` | Adaptar | OCE-58 | n/e | Publicação continua separada (OCE-75) |
| F24 | Exportar H.264, `.srt`, créditos, narração | `rotas_entrega.py` | Disponível | OCE-58 | OK | MP4 H.264 1080p30 e AAC 48 kHz; demais exportações não exercitadas |
| F25 | Versões em outros idiomas (EN, ES) | `shorts/idiomas.py` | Experimental | OCE-58 | n/e | Módulo mora na pasta de funções pagas; verificar |
| F26 | Estimativa de créditos antes de produzir | `estudios/longo/creditos.py` | Disponível | OCE-55 | n/e | Útil ao orçamento do spec |
| F27 | Prévia de 10 s antes de gravar tudo | `estudios/longo/gaveta.json` (`pr_previa_10s`) | Disponível | OCE-58 | n/e | |

## 2. Voz

| ID | Funcionalidade | Onde está | Categoria | Destino | Baseline | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| F30 | OmniVoice (voz local, instalador, modelos) | `omnivoice_motor/`, `voz/omnivoice/` | Excluída por decisão | OCE-46, OCE-59 | n/e | Remover e provar ausência por teste |
| F31 | Clonagem de voz e voz por descrição | via OmniVoice | Excluída por decisão | OCE-59 | n/e | Também exigiria autorização registrada (história 60) |
| F32 | 10 vozes prontas (FLEURS, CC BY 4.0) | `pacotes/vozes-prontas.zip` | Excluída por decisão | OCE-46 | n/e | Só servem à clonagem; não importar |
| F33 | Fish Audio | `voz/voz_api.py` | Adaptar | OCE-59 | n/e | Chave no Dashboard; teste somente leitura |
| F34 | Google Text-to-Speech | `voz/voz_api.py` | Adaptar | OCE-59 | n/e | Idem |
| F35 | ElevenLabs | `voz/voz_api.py` | Experimental | OCE-59 | n/e | Fora do spec; manter desligado |
| F36 | Gemini e Groq (voz e tempos grátis) | `voz/gemini.py`, `groq.py` | Experimental | OCE-59 | n/e | Chaves externas; tempos têm alternativa local |
| F37 | Estúdio de narração (50 mil caracteres, pausas, velocidade, refazer bloco) | `estudios/voz/*` | Adaptar | OCE-59 | n/e | |
| F38 | Ajustes de voz por canal com versões | novo | Adaptar | OCE-59 | n/e | Não existe no motor; implementação nova |

## 3. Edição, chat e memória

| ID | Funcionalidade | Onde está | Categoria | Destino | Baseline | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| F40 | Linha do tempo multitrilha (selecionar, mover, lâmina, ímã, volume, velocidade, fades) | `producao/linha.py`, `rotas_linha.py` | Adaptar | OCE-66 | n/e | Lógica preservada; documento vira base de revisões |
| F41 | Desfazer e refazer (fotografia em memória) | `producao/linha.py` | Adaptar | OCE-67 | n/e | Insuficiente para recuperação; vira rascunho persistido |
| F42 | Versões da linha do tempo (salvar, restaurar) | `producao/linha.py` | Adaptar | OCE-67 | n/e | Vira revisão imutável com `origin` e `parentId` |
| F43 | Regerar mídia ou voz de um bloco; trocar cena | `rotas_cenas.py`, `rotas_blocos.py` | Adaptar | OCE-66 | n/e | |
| F44 | Aprovação de storyboard, adicionar plano, dividir cena | `producao/edicao.py` | Adaptar | OCE-58 | n/e | |
| F45 | Tirar vícios de fala e encurtar pausas | `producao/edicao.py` | Disponível | OCE-66 | n/e | |
| F46 | Chat integrado que lê o projeto | `rotas_chat.py` | Adaptar | OCE-62 | n/e | Passa pelo TARS e pelo Context Router |
| F47 | "Aprendeu e já vale" (regras a partir de comentários) | `producao/licoes.py` | Adaptar | OCE-72 | n/e | Falta escopo e aprovação do Samuel |
| F48 | Memória do canal | `memoria_canal.py` | Redundante | OCE-72 | n/e | TARS-BRAIN é a fonte de verdade |
| F49 | IA de texto por função (principal e reserva) | `llm.py`, tela Cérebro | Adaptar | OCE-55 | n/e | Vira presets global, canal e etapa |
| F50 | Modo "IA guia escreve" (fila `tarefas_ia`) | `ia_guia.py` | Adaptar | OCE-53 | OK | Ponto de integração da Execution port |
| F51 | CLIs de IA instalados (Claude Code, Codex, Antigravity) | `llm.py` | Adaptar | OCE-54 | n/e | Standalone Mode; login oficial, sem guardar senha |
| F52 | IA por chave (OpenAI, OpenRouter, Gemini, Groq) | `llm.py` | Bloqueada | OCE-55 | n/e | Gasto; só com autorização |

## 4. Gestão, plataforma e interface

| ID | Funcionalidade | Onde está | Categoria | Destino | Baseline | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| F60 | Oráculo (carteira de canais, agenda, notas, logins) | `oraculo/` | Redundante | OCE-56 | n/e | Aproveitar formulários e registros; app separado não entra |
| F61 | Cidade Pandora (canais como ruas, etapas como casas) | `reinado/`, `rotas_cidade.py` | Experimental | OCE-52 | n/e | Fora da 1.0 salvo decisão; usa NASA GIBS e Mapillary |
| F62 | Mapa de obra (GroundingDINO, SAM 2) | `gpu/mapa_obra_gpu.py` | Bloqueada | OCE-69 | bloq. | GPU; sem uso no spec |
| F63 | Interface React com 27 áreas | `interface/src`, `pandora/web/nova` | Adaptar | OCE-52 | OK | Reestilizar com tokens TARS; decidir portar ou isolar por tela |
| F64 | Servidor MCP | `pandora_mcp.py`, `servidor/mcp.py` | Redundante | OCE-47 | n/e | Mapa de operações; Engine port usa HTTP direto |
| F65 | CLI `python -m pandora` | `__main__.py` | Disponível | OCE-47 | OK | Usada no baseline |
| F66 | Tela Marlene (link para site de terceiros) | `interface/.../Marlene.jsx` | Excluída por decisão | OCE-46 | n/e | |
| F67 | Chat de suporte e consertos | `suporte.py`, `conserto.py` | Redundante | OCE-46 | n/e | O TARS suporta; "reparar instalação" abre PowerShell com Bypass |
| F68 | Atualizador (`git fetch`) e "Buscar atualização" | `atualizacao.py`, `.bat` | Excluída por decisão | OCE-46 | n/e | Atualização só por nova importação com commit fixado |
| F69 | Conferência de repositórios de estilos (`git ls-remote`) | `rotas_repos.py` | Excluída por decisão | OCE-46 | n/e | |
| F70 | Link de Discord e comunidade | interface | Excluída por decisão | OCE-46 | n/e | |

## 5. Instaladores, extensão e conexões

| ID | Funcionalidade | Onde está | Categoria | Destino | Baseline | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| F80 | Instalador e `.bat` (Python, PyTorch, Node, modelos, atalho) | `INSTALAR_PANDORA.bat`, `instalar.ps1` | Bloqueada | OCE-46 | bloq. | Não executado; só após auditar etapa a etapa (feito); provisionamento próprio no Samnote e SamPC |
| F81 | Diagnóstico do PC e catálogo de problemas | `diagnosticar.ps1` | Redundante | OCE-69 | n/e | Relatório de hardware próprio (doc 05) |
| F82 | Extensão do navegador (geração de imagem em Flow, ChatGPT, Gemini, Meta AI, Grok, Dreamina, Qwen) | `extensao/` | Bloqueada | OCE-55 | n/e | Permissão `debugger`; termos dos sites; rota autorizada é AXIS via Whisk/Flow |
| F83 | Geração de imagem no navegador (fila de prompts) | `rotas_flow_lote.py` | Bloqueada | OCE-55 | n/e | Depende de F82 |
| F84 | Conexões AI33 e HeyGen | `servicos.js` | Indisponível na versão pública | n/a | n/e | Marcadas "ligação ainda não construída" |

## 6. Somente na versão paga

Nenhum destes itens existe no código. Nenhuma trava será contornada e a
vitrine fica fora da importação (ver proveniência).

| ID | Funcionalidade | Categoria | Observação |
| --- | --- | --- | --- |
| F90 | Estúdio de Shorts 9:16 | Indisponível na versão pública | Recusado em `projeto.py`; capacidade vertical é pendente (OCE-70) |
| F91 | Cortes (um vídeo vira vários Shorts) | Indisponível na versão pública | Fora da 1.0 |
| F92 | Mímico (copiar estilo de vídeo) | Indisponível na versão pública | |
| F93 | Personagens, Blocos 3D, Documentário 3D | Indisponível na versão pública | |
| F94 | Os 19 motores de animação em vídeo e as gavetas além de longo e voz | Indisponível na versão pública | |
| F95 | 110 estilos de vídeo longo e mais de 500 vozes | Indisponível na versão pública | O catálogo próprio do Studio cobre o necessário |
| F96 | Conta por assinatura | Indisponível na versão pública | |
| F97 | Vitrine paga (`pandora/web/vitrine/*`) | Bloqueada (licença) | Fora da licença do código; não importar |

## 7. Pendências de 9:16 (história 107)

Cada capacidade vertical ausente na versão pública, para ser tratada pela
issue OCE-70 com implementação própria ou licenciada:

1. Criação de projeto 9:16 (recusa em `projeto.py`).
2. Enquadramento vertical e safe areas de legenda.
3. Cenas de motion em 1080×1920 e estilos compatíveis (hoje todos os pacotes
   são 16:9; confirmar `pacote.json` por estilo).
4. Render e codificação em vertical.
5. Preview 480×854 com narração (já aceito pelo Review Center).
6. Cortes e recorte de pessoas (fora da 1.0).

## 8. Resumo

| Categoria | Itens |
| --- | --- |
| Disponível | F01, F03, F06, F07, F08, F16, F17, F20, F24, F26, F27, F45, F65 |
| Adaptar | F02, F05, F09, F10, F11, F19, F21, F22, F23, F33, F34, F37, F38, F40–F44, F46, F47, F49–F51, F63 |
| Redundante | F48, F60, F64, F67, F81 |
| Experimental | F04, F12, F13, F18, F25, F35, F36, F61 |
| Excluída por decisão | F30, F31, F32, F66, F68, F69, F70 |
| Indisponível na versão pública | F84, F90–F96 |
| Bloqueada | F14, F15, F52, F62, F80, F82, F83, F97 |

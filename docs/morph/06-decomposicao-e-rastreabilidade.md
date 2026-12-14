# Decomposição em issues e rastreabilidade (M01, bloco f)

Data: 2026-12-12. Issues filhas do OCE-43, projeto "TARS | Engenharia e automações", criadas com `orca linear save-issue` depois de buscar duplicatas (`orca linear search MORPH` e `M0`: só existiam OCE-44 e OCE-45). Cada issue tem objetivo, dependências (relação `blocked-by` no Linear), escopo, critérios de aceite, histórias cobertas e orientação de paralelismo. Rastreabilidade completa: história, issue, PR, teste e evidência. As colunas PR, teste e evidência são preenchidas por cada issue ao ser concluída.

## 1. Issues

| Issue | Milestone | Título | Depende de | Histórias |
| --- | --- | --- | --- | --- |
| [OCE-44](https://linear.app/oceandigi/issue/OCE-44) | M01 | Auditoria, importação isolada, baseline e decomposição | OCE-43 | 5, 105 (Samnote), 121, 122 |
| [OCE-46](https://linear.app/oceandigi/issue/OCE-46) | M01 | Importar o Motor MORPH para o repositório privado (área de terceiros, sem OmniVoice, sem marca) | OCE-44 | 4, 5, 54 |
| [OCE-47](https://linear.app/oceandigi/issue/OCE-47) | M01 | Foundation do servidor: Engine port, supervisor do Motor MORPH e token local | OCE-46 | 4, 7 |
| [OCE-48](https://linear.app/oceandigi/issue/OCE-48) | M01 | Higiene do repositório: setup do Orca (pnpm→npm) e documentação técnica MORPH | OCE-44 | 121, 122 |
| [OCE-49](https://linear.app/oceandigi/issue/OCE-49) | M01 | Continuidade: checkpoints, retomada após limite de uso e relatório de milestone | OCE-48 | 121, 122, 123, 124, 125 |
| [OCE-50](https://linear.app/oceandigi/issue/OCE-50) | M02 | Destravar os PRs #18 (Home) e #15 (Canais e LowTicket) antes do shell MORPH | OCE-44 | 7 |
| [OCE-51](https://linear.app/oceandigi/issue/OCE-51) | M02 | Seletor global de aplicações e shell do MORPH (navegação própria, tokens TARS) | OCE-47 | 1, 2, 3, 6, 7 |
| [OCE-52](https://linear.app/oceandigi/issue/OCE-52) | M02 | Página "Proveniência e licenças" e fronteira de UI das telas externas | OCE-51 | 4, 5 |
| [OCE-53](https://linear.app/oceandigi/issue/OCE-53) | M03 | Execution port e adaptador Orca (Item por vídeo, workers por etapa, perguntas) | OCE-47 | 8, 10, 11, 12, 13, 14 |
| [OCE-54](https://linear.app/oceandigi/issue/OCE-54) | M03 | Standalone Mode, login oficial dos CLIs e contingência com lease único | OCE-53 | 8, 9, 15, 16, 17, 18, 19 |
| [OCE-55](https://linear.app/oceandigi/issue/OCE-55) | M03 | Centro de conexões, descoberta de modelos e presets por etapa | OCE-53 | 20, 21, 22, 23, 24, 25, 26 |
| [OCE-56](https://linear.app/oceandigi/issue/OCE-56) | M04 | Channel Manager: identidade permanente, formulários e assistente guiado pelo TARS | OCE-53 | 33, 34, 35, 36, 37, 38 |
| [OCE-57](https://linear.app/oceandigi/issue/OCE-57) | M04 | Channel DNA versionado e compilador por etapa | OCE-56 | 39, 40, 41, 42, 43 |
| [OCE-58](https://linear.app/oceandigi/issue/OCE-58) | M05 | Production Studio: esteira por canal, modos Manual/Copilot/Autopilot e manifesto único | OCE-47, OCE-57 | 61, 62, 63, 66, 67, 68 |
| [OCE-59](https://linear.app/oceandigi/issue/OCE-59) | M05 | Voz e narração: Fish Audio, Google e locução importada; remoção do OmniVoice; tempos de palavra | OCE-46 | 54, 55, 56, 57, 58, 59, 60 |
| [OCE-60](https://linear.app/oceandigi/issue/OCE-60) | M05 | Estrutura canônica de arquivos e manifestos (ids explícitos, sem "mais recente" por data) | OCE-47 | 96, 97, 98 |
| [OCE-61](https://linear.app/oceandigi/issue/OCE-61) | M05 | Engenharia de roteiro preservada e leitura no Document Reader | OCE-58 | 64, 65 |
| [OCE-62](https://linear.app/oceandigi/issue/OCE-62) | M05 | Chat contextual TARS (gaveta, mobile, referências e histórico) | OCE-51, OCE-53 | 27, 28, 29, 30, 31, 32 |
| [OCE-63](https://linear.app/oceandigi/issue/OCE-63) | M06 | Creative Library: catálogo único de estilos e migração dos estilos próprios | OCE-46, OCE-57 | 44, 45, 48, 49 |
| [OCE-64](https://linear.app/oceandigi/issue/OCE-64) | M06 | Amostras reais da biblioteca e status funcional por render | OCE-63, OCE-68 | 46, 47 |
| [OCE-65](https://linear.app/oceandigi/issue/OCE-65) | M06 | Studio Lab: experimentos sem canal, versões e promoção ao catálogo | OCE-63 | 50, 51, 52, 53 |
| [OCE-66](https://linear.app/oceandigi/issue/OCE-66) | M07 | Timeline multitrilha e vistas storyboard/blocos do mesmo documento | OCE-58, OCE-52 | 69, 70, 72, 73, 74, 75 |
| [OCE-67](https://linear.app/oceandigi/issue/OCE-67) | M07 | Rascunho com autosave, revisões imutáveis, comparação e restauração | OCE-60 | 71, 76, 77, 78, 79, 80, 81, 82, 83, 84 |
| [OCE-68](https://linear.app/oceandigi/issue/OCE-68) | M08 | Render Farm: fila no Samnote e executor de render sem IA | OCE-47 | 100, 102, 103, 104 |
| [OCE-69](https://linear.app/oceandigi/issue/OCE-69) | M08 | SamPC como executor preferencial: relatório de hardware e instalação do executor | OCE-68 | 101, 105 |
| [OCE-70](https://linear.app/oceandigi/issue/OCE-70) | M08 | Validação técnica curta em 9:16 com motores nossos ou componentes licenciados | OCE-68, OCE-63 | 106, 107 |
| [OCE-71](https://linear.app/oceandigi/issue/OCE-71) | M09 | Review Center integrado à esteira: links exatos e feedback por cena, posição e timecode | OCE-67 | 85, 86, 87, 88, 89 |
| [OCE-72](https://linear.app/oceandigi/issue/OCE-72) | M09 | Creative Memory: MORPH.md, aprendizados por escopo e promoção com aprovação | OCE-56 | 90, 91, 92, 93, 94, 95 |
| [OCE-73](https://linear.app/oceandigi/issue/OCE-73) | M09 | QA técnico e QA criativo separados | OCE-58 | 85, 86 |
| [OCE-74](https://linear.app/oceandigi/issue/OCE-74) | M10 | Channel Intelligence: métricas do YouTube com proveniência, calendário e produtos | OCE-56 | 108, 109, 110, 111, 112 |
| [OCE-75](https://linear.app/oceandigi/issue/OCE-75) | M10 | Publicação por autorização de entrega (render e publicação separados) | OCE-74, OCE-71 | 113, 114, 115, 120 |
| [OCE-76](https://linear.app/oceandigi/issue/OCE-76) | M11 | Migração do Jardim Vertical para a nova estrutura e Channel DNA | OCE-57, OCE-60, OCE-63 | 99, 116, 117 |
| [OCE-77](https://linear.app/oceandigi/issue/OCE-77) | M11 | Backlog editorial: Prevenidos Perú preservado com tarefa de revalidação | OCE-44 | 126 |
| [OCE-78](https://linear.app/oceandigi/issue/OCE-78) | M12 | Piloto: episódio novo do Jardim Vertical até o Review Center, sem publicar | OCE-76, OCE-71, OCE-69, OCE-73 | 118, 119, 120 |
| [OCE-79](https://linear.app/oceandigi/issue/OCE-79) | M12 | Suíte de recuperação e continuidade ponta a ponta | OCE-54, OCE-68, OCE-67, OCE-49 | 17, 19, 102, 123, 124 |
| [OCE-80](https://linear.app/oceandigi/issue/OCE-80) | M12 | Release 1.0: critérios de aceite, relatório final e tag | OCE-78, OCE-79 | 125, 121 |
| [OCE-45](https://linear.app/oceandigi/issue/OCE-45) | M01 (complemento C) | Transição do bot MORPH para competência do TARS | já existente | fora das 126 histórias (conflito a reconciliar no spec) |

## 2. Ordem recomendada e paralelismo

1. **Agora, em paralelo (sem conflito de arquivo):** OCE-46 (importação), OCE-48 (higiene e setup do Orca), OCE-49 (continuidade), OCE-77 (backlog Prevenidos Perú) e a decisão sobre os PRs #18 e #15 (OCE-50).
2. **Em seguida:** OCE-47 (`server/src/morph/`, Engine port) e, depois do OCE-46, OCE-59 (voz), OCE-60 (arquivos) e OCE-68 (fila de render). Todos tocam pastas novas.
3. **OCE-51 (shell)** só depois de decidir os PRs #18 e #15, porque os três tocam `App.tsx`, `Navegacao.tsx` e `rota.ts`.
4. **M03** (OCE-53, OCE-54, OCE-55) corre em paralelo com M02, usando `shared/morph.ts` separado de `shared/contrato.ts`.
5. **M04 e M05** dependem do Brain port e do DNA; **M06**, **M07**, **M08-V916**, **M09** e **M10** seguem as relações do Linear.
6. **M11 e M12** são sequenciais e exclusivos (pasta do canal e piloto).

### Próxima issue executável recomendada

**OCE-46** (importação do Motor MORPH). Só depende da M01 e escreve apenas numa pasta nova. Em paralelo seguro: OCE-48, OCE-49, OCE-77 e a análise dos PRs. OCE-47 começa quando OCE-46 fechar a árvore importada, ou imediatamente se usar um fake da Engine port. OCE-59, OCE-60 e OCE-68 não colidem com ela.

## 3. Cobertura dos testes adicionais do complemento B

| Teste do complemento B | Issues |
| --- | --- |
| Reinício do backend | OCE-47, OCE-68, OCE-79 |
| Reinício do motor | OCE-47, OCE-79 |
| Morte inesperada de workers | OCE-49, OCE-79 |
| Limites de uso dos modelos | OCE-55, OCE-49 |
| Orca indisponível; contingência por CLI direta; reconciliação | OCE-53, OCE-54, OCE-79 |
| SamPC desligado durante processamento | OCE-68, OCE-79 |
| Expiração de leases | OCE-68, OCE-79 |
| Executor antigo volta depois de perder o lease | OCE-54, OCE-68, OCE-79 |
| Recuperação de rascunhos | OCE-67, OCE-79 |
| Retomada de issue a partir do checkpoint | OCE-49, OCE-79 |
| QA técnico separado do criativo | OCE-73, OCE-61, OCE-64 |
| Edição real na timeline; invalidação de dependências | OCE-66 |
| Autosave, revisão MANUAL, comparação, restauração, links históricos | OCE-67, OCE-71 |
| Orca Mode real e Standalone Mode real | OCE-53, OCE-54 |
| Provedores de voz existentes | OCE-59 |
| Celular via Tailscale | OCE-51, OCE-71 |

Vale a regra do complemento: mocks servem aos testes automatizados, mas não substituem evidência das integrações reais; retomada automática só conta como implementada com teste real.

## 4. Matriz de rastreabilidade história → issues

Estado inicial: todas as histórias têm pelo menos uma issue (126 de 126). As colunas "PR", "Teste" e "Evidência" ficam com travessão até a entrega e são atualizadas no PR de cada issue.

### Acesso, navegação e identidade (histórias 1 a 7)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 1 | OCE-51 | — | — | — |
| 2 | OCE-51 | — | — | — |
| 3 | OCE-51 | — | — | — |
| 4 | OCE-46, OCE-47, OCE-52 | OCE-52 (este PR) | `web/src/telas/ProvenienciaLicencas.test.tsx`, `server/test/morph-proveniencia.test.ts` | Página `#/morph/proveniencia` (100% de `LICENCAS.md`, commit/origem, GPL/GSAP/CC BY, lacunas desconhecidas) e varredura sem marca externa fora da página técnica |
| 5 | OCE-44, OCE-46, OCE-52 | OCE-52 (este PR) | `web/src/telas/ProvenienciaLicencas.test.tsx`, `server/test/morph-proveniencia.test.ts` | [33-fronteira-ui-telas.md](33-fronteira-ui-telas.md): decisão por tela (portar vs montar isolado) cobrindo 31 áreas externas + casco e fronteira da OCE-66 |
| 6 | OCE-51 | — | — | — |
| 7 | OCE-47, OCE-50, OCE-51 | — | — | — |

### Execution Engine (histórias 8 a 19)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 8 | OCE-53, OCE-54 | — | — | — |
| 9 | OCE-54 | — | — | — |
| 10 | OCE-53 | — | — | — |
| 11 | OCE-53 | — | — | — |
| 12 | OCE-53 | — | — | — |
| 13 | OCE-53 | — | — | — |
| 14 | OCE-53 | — | — | — |
| 15 | OCE-54 | — | — | — |
| 16 | OCE-54 | — | — | — |
| 17 | OCE-54, OCE-79 | — | — | — |
| 18 | OCE-54 | — | — | — |
| 19 | OCE-54, OCE-79 | — | — | — |

### Conexões, modelos e presets (histórias 20 a 26)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 20 | OCE-55 | — | — | — |
| 21 | OCE-55 | — | — | — |
| 22 | OCE-55 | — | — | — |
| 23 | OCE-55 | — | — | — |
| 24 | OCE-55 | — | — | — |
| 25 | OCE-55 | — | — | — |
| 26 | OCE-55 | — | — | — |

### Chat contextual TARS (histórias 27 a 32)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 27 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |
| 28 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |
| 29 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |
| 30 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |
| 31 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |
| 32 | OCE-62 | PR draft OCE-62 | `morph-chat-http.test.ts`, `ChatTars.test.tsx` | `docs/morph/35-chat-contextual-tars.md` (Standalone sem executor de chat: limitação explícita) |

### Channel Manager (histórias 33 a 38)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 33 | OCE-56 | — | — | — |
| 34 | OCE-56 | — | — | — |
| 35 | OCE-56 | — | — | — |
| 36 | OCE-56 | — | — | — |
| 37 | OCE-56 | — | — | — |
| 38 | OCE-56 | — | — | — |

### Channel DNA (histórias 39 a 43)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 39 | OCE-57 | — | — | — |
| 40 | OCE-57 | — | — | — |
| 41 | OCE-57 | — | — | — |
| 42 | OCE-57 | — | — | — |
| 43 | OCE-57 | — | — | — |

### Creative Library (histórias 44 a 49)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 44 | OCE-63 | — | — | — |
| 45 | OCE-63 | — | — | — |
| 46 | OCE-64 | — | — | — |
| 47 | OCE-64 | — | — | — |
| 48 | OCE-63 | — | — | — |
| 49 | OCE-63 | — | — | — |

### Studio Lab (histórias 50 a 53)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 50 | OCE-65 | — | — | — |
| 51 | OCE-65 | — | — | — |
| 52 | OCE-65 | — | — | — |
| 53 | OCE-65 | — | — | — |

### Vozes e narração (histórias 54 a 60)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 54 | OCE-46, OCE-59 | — | — | — |
| 55 | OCE-59 | — | — | — |
| 56 | OCE-59 | — | — | — |
| 57 | OCE-59 | — | — | — |
| 58 | OCE-59 | — | — | — |
| 59 | OCE-59 | — | — | — |
| 60 | OCE-59 | — | — | — |

### Production Studio e modos (histórias 61 a 68)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 61 | OCE-58 | — | — | — |
| 62 | OCE-58 | — | — | — |
| 63 | OCE-58 | — | — | — |
| 64 | OCE-61 | — | — | — |
| 65 | OCE-61 | — | — | — |
| 66 | OCE-58 | — | — | — |
| 67 | OCE-58 | — | — | — |
| 68 | OCE-58 | — | — | — |

### Timeline e edição por blocos (histórias 69 a 75)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 69 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `TimelineMorph.test.tsx` | Edição multitrilha sobre o documento persistido compartilhado |
| 70 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `morph-timeline.test.ts` | Seleção, movimento, corte, snap, duração, volume, velocidade, fades, mídia e propriedades |
| 71 | OCE-67 | — | — | — |
| 72 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `TimelineMorph.test.tsx` | Storyboard, blocos e timeline projetam o mesmo documento |
| 73 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `morph-execucao.test.ts`, `morph-timeline.test.ts` | Pedido contextual TARS carrega o clipe selecionado ao Item vinculado |
| 74 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `morph-timeline.test.ts` | Contrato do motor condiciona regeneração de cena/bloco e registra dependências |
| 75 | OCE-66 | [PR #57](https://github.com/samuelnatan/dashboard-tars/pull/57) | `morph-timeline.test.ts` | SQLite persiste dependências pendentes; UI exibe e marca como vistas |

### Rascunhos e histórico de revisões (histórias 76 a 84)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 76 | OCE-67 | — | — | — |
| 77 | OCE-67 | — | — | — |
| 78 | OCE-67 | — | — | — |
| 79 | OCE-67 | — | — | — |
| 80 | OCE-67 | — | — | — |
| 81 | OCE-67 | — | — | — |
| 82 | OCE-67 | — | — | — |
| 83 | OCE-67 | — | — | — |
| 84 | OCE-67 | — | — | — |

### Review Center (histórias 85 a 89)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 85 | OCE-71, OCE-73 | — | — | — |
| 86 | OCE-71, OCE-73 | — | — | — |
| 87 | OCE-71 | — | — | — |
| 88 | OCE-71 | — | — | — |
| 89 | OCE-71 | — | — | — |

### Creative Memory (histórias 90 a 95)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 90 | OCE-72 | — | — | — |
| 91 | OCE-72 | — | — | — |
| 92 | OCE-72 | — | — | — |
| 93 | OCE-72 | — | — | — |
| 94 | OCE-72 | — | — | — |
| 95 | OCE-72 | — | — | — |

### Arquivos e manifestos (histórias 96 a 99)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 96 | OCE-60 | — | — | — |
| 97 | OCE-60 | — | — | — |
| 98 | OCE-60 | — | — | — |
| 99 | OCE-76 | — | — | — |

### Render Farm (histórias 100 a 105)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 100 | OCE-68 | — | — | — |
| 101 | OCE-69 | — | — | — |
| 102 | OCE-68, OCE-79 | — | — | — |
| 103 | OCE-68 | — | — | — |
| 104 | OCE-68 | — | — | — |
| 105 | OCE-44, OCE-69 | — | — | — |

### Formatos (histórias 106 a 107)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 106 | OCE-70 | OCE-70 (este PR) | `server/test/render-vertical.test.ts` | [31-validacao-vertical-9x16.md](31-validacao-vertical-9x16.md): job `3c74c3ea` no SamPC recebido no Samnote (`ba71fc4f…`, `1080x1920`, `15,0 s`), sem chamar o motor pago |
| 107 | OCE-70 | OCE-70 (este PR) | `server/test/render-vertical.test.ts` | Lista de capacidades verticais pendentes e limitações reais em [31-validacao-vertical-9x16.md](31-validacao-vertical-9x16.md) e [04-matriz-funcionalidades.md §7](04-matriz-funcionalidades.md#7-pendências-de-916-história-107) |

Capacidades verticais pendentes (história 107, todas sem contornar travas da versão paga):

1. Criação de projeto nativo 9:16 fora do motor importado (`projeto.py` segue recusando `9:16`).
2. Cenas de motion em HTML em `1080x1920` e estilos compatíveis na Creative Library (pacotes atuais são `16:9`).
3. Enquadramento inteligente (crop/pan por assunto) e posicionamento de legendas em *safe areas* verticais (hoje o reframe FFmpeg usa escala inteira 16:9 sobre fundo desfocado, mantendo legendas queimadas da fonte).
4. Aceleração por GPU no perfil vertical em produção (`h264_nvenc` configurável via `encoder_vertical`, validado neste ciclo com `libx264`).
5. Prévia `480x854` com narração e cortes/recorte de pessoas (fora da 1.0).

### Channel Intelligence (histórias 108 a 112)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 108 | OCE-74 | — | — | — |
| 109 | OCE-74 | — | — | — |
| 110 | OCE-74 | — | — | — |
| 111 | OCE-74 | — | — | — |
| 112 | OCE-74 | — | — | — |

### Publicação (histórias 113 a 115)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 113 | OCE-75 | — | — | — |
| 114 | OCE-75 | — | — | — |
| 115 | OCE-75 | — | — | — |

### Migração e piloto (histórias 116 a 120)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 116 | OCE-76 | — | — | — |
| 117 | OCE-76 | — | — | — |
| 118 | OCE-78 | — | — | — |
| 119 | OCE-78 | — | — | — |
| 120 | OCE-75, OCE-78 | — | — | — |

### Continuidade e gestão (histórias 121 a 126)

| História | Issues | PR | Teste | Evidência |
| --- | --- | --- | --- | --- |
| 121 | OCE-44, OCE-48, OCE-49, OCE-80 | — | — | — |
| 122 | OCE-44, OCE-48, OCE-49 | — | — | — |
| 123 | OCE-49, OCE-79 | — | — | — |
| 124 | OCE-49, OCE-79 | — | — | — |
| 125 | OCE-49, OCE-80 | — | — | — |
| 126 | OCE-77 | — | — | — |

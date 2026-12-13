# Fronteira de UI das telas externas: portar vs montar isolado (OCE-52)

Data: 2026-12-13. Issue Linear: **OCE-52** (M02). Base: matriz de funcionalidades ([04-matriz-funcionalidades.md](04-matriz-funcionalidades.md)), auditoria do motor externo ([02-auditoria-motor-externo.md](02-auditoria-motor-externo.md)), inventário de `interface/` em `engine/motor-morph/MANIFESTO.json` e política de importação em [engine/PROVENIENCIA.md](../../engine/PROVENIENCIA.md).

Na importação do Motor MORPH (`scripts/morph-import/regras.py`), `interface/` e o artefato compilado `pandora/web/nova/` foram **excluídos** porque citavam OmniVoice, vitrine paga e identidade visual externa, além de falarem diretamente com a API Python em `127.0.0.1:4330` sem token. Portanto, nenhuma tela `.jsx` do repositório de origem entra como cópia direta no `web/`. A decisão abaixo define, área por área, o que deve ser **portado** para componentes React + TypeScript nativos do Dashboard TARS (com tokens `--morph` e endpoints `/api/morph/*`), o que deve ser **montado em fronteira isolada** (iframe/sandbox/player desacoplado) e o que é **substituído**, **excluído** ou **bloqueado**.

## 1. Critérios de decisão

| Estratégia | Quando aplicar | Regras de fronteira |
| --- | --- | --- |
| **Portar** | Telas de edição, formulários, filas, revisão, bibliotecas e configurações que precisam dos tokens TARS, acessibilidade, hash routing e contratos `/api/morph/*` | Reescrever/adaptar em `web/src/telas/` e `web/src/componentes/` preservando fluxos, validações e regras de negócio originais; nunca importar CSS externo, marca externa nem `api.js` da porta `4330` |
| **Montar isolado** | Superfícies que executam HTML/CSS/JS arbitrário de pacotes de motion, GSAP, `three.js` ou visualização de mídia renderizada fora do DOM do Dashboard | Isolar em `iframe` com `sandbox` restrito, worker dedicado ou player MP4 480p servido pelo backend (`/api/morph/...`); nunca injetar scripts de motion ou GSAP no bundle nem no DOM principal do Dashboard |
| **Portar + fronteira isolada na prévia** | Telas nativas do estúdio (como Timeline, Cenas e Direção) que combinam controles nativos TARS com prévia visual de cenas HTML/motion ou vídeo | Controles, trilhas, blocos, estado e revisão ficam portados no Dashboard; a prévia da cena roda em fronteira isolada (vídeo 480p ou iframe isolado) |
| **Substituída por módulo TARS** | Áreas já cobertas por módulos nativos do Dashboard TARS ou TARS-BRAIN | Reutilizar o componente/módulo existente (`Document Reader`, `Review Center`, `Canais`, Chat TARS); não duplicar |
| **Excluída por decisão** | Telas ligadas ao OmniVoice, atualizador, suporte externo, Discord ou links de terceiros | Não portar nem montar; manter fora da UI |
| **Bloqueada / Experimental** | Recursos pagos (`vitrine`, Shorts 9:16 pagos) ou módulos experimentais fora do caminho crítico da 1.0 | Não desbloquear travas pagas; manter fora da 1.0 salvo decisão explícita |

## 2. Decisão por área de tela externa (`interface/telas_partes/*.json` e `casco/`)

Cobertura completa das 31 definições de tela em `interface/telas_partes/` e do casco original registrados no `MANIFESTO.json`:

| Área externa (`interface/`) | Origem principal (`interface/src/`) | Categoria M01 | Decisão de UI | Destino no Dashboard / Issue | Justificativa e fronteira |
| --- | --- | --- | --- | --- | --- |
| `casco` (navegação e janelas) | `casco/Painel.jsx`, `Projeto.jsx`, `ProjetoMenu.jsx`, `Janela.jsx` | Adaptar / Redundante | **Substituída por módulo TARS** | Shell `#/morph` (OCE-51) | O seletor global e `Navegacao.tsx` já substituem o casco com tokens TARS |
| `conversa` (chat integrado) | `telas/conversa/ConversaProjeto.jsx`, `casco/Conversa.jsx` | Adaptar | **Substituída por módulo TARS** | Chat contextual TARS (OCE-62) | Passa pelo TARS e Context Router em gaveta/mobile, sem chat paralelo do motor |
| `inicio` | `telas/Inicio.jsx` | Adaptar | **Substituída por módulo TARS** | `#/morph` (`Morph.tsx`, OCE-51 / OCE-58) | A visão geral do estúdio substitui a página inicial do motor |
| `projetos` | `telas/projetos/*` (`Projetos.jsx`, `EmProducao.jsx`, `Pastas.jsx`) | Adaptar | **Portar** | `#/morph` Estúdio (OCE-58) | Lista de produções, filtros e retomada por hash sobre `/api/morph/producao` |
| `projeto_ideia` | `telas/projeto/Ideia.jsx`, `NovoLongo.jsx`, `Tamanho.jsx` | Adaptar | **Portar** | `#/morph` Estúdio (OCE-58) | Formulário de novo episódio ligado ao Channel DNA; trava `9:16` do motor preservada (sem contornar) |
| `projeto_plano` | `telas/projeto/ResumoPlano.jsx`, `PlanoCarga.jsx`, `Segmentos.jsx` | Adaptar | **Portar** | `#/morph` Estúdio (OCE-58) | Visualização de plano e segmentos em cartões TARS |
| `projeto_producao` | `telas/projeto/Producao.jsx`, `PdEtapas.jsx`, `PdLinha.jsx`, `PdPlayer.jsx` | Adaptar | **Portar + fronteira isolada na prévia** | `#/morph` Estúdio (OCE-58) | Painel de etapas e retomada portado; `PdPlayer` usa stream MP4/480p isolado |
| `projeto_roteiro` | `telas/projeto/Roteiro*.jsx` | Adaptar | **Substituída / Portar** | `#/morph/roteiro` + `LeitorRoteiroMorph.tsx` (OCE-61) | Leitura obrigatoriamente no `Document Reader` existente; edição/ações de bloco portadas sobre `/api/morph/roteiros` |
| `projeto_voz` | `telas/projeto/Voz*.jsx` | Disponível / Adaptar | **Portar** (sem OmniVoice) | `#/morph/voz` (OCE-59) | Importação de locução, Fish Audio, Google e tempos por palavra; fluxo de clonagem removido |
| `projeto_audio` | `telas/audio/*` (`Audio.jsx`, `Legenda.jsx`, `Musica.jsx`, `Faixas.jsx`) | Adaptar | **Portar** | `#/morph/voz` e `#/morph/cenas` (OCE-58, OCE-59) | Ajustes de legenda, mixagem e crédito CC BY 4.0 automático quando usar trilha livre |
| `projeto_direcao` | `telas/direcao/*` (`Direcao.jsx`, `EstilosMotion.jsx`, `Takes.jsx`) | Adaptar | **Portar + fronteira isolada na prévia** | `#/morph/cenas` (OCE-58, OCE-66) | Direção por cena e validação portadas; prévia de motion HTML/GSAP isolada |
| `projeto_cenas` | `telas/cenas/*` (`Cenas.jsx`, `ListaCenas.jsx`, `TrocarMidia.jsx`, `Estimativa.jsx`) | Adaptar | **Portar + fronteira isolada na prévia** | `#/morph/cenas` (OCE-58, OCE-66) | Seleção de mídia e troca por cena portadas; render/preview de cena HTML isolado |
| `projeto_linha` | `telas/linha/*` (`Linha.jsx`, `Pistas.jsx`, `Ferramentas.jsx`, `Previa.jsx`, `AbaVersoes.jsx`) | Adaptar | **Portar + fronteira isolada na prévia** | `#/morph/cenas` Timeline (OCE-66, OCE-67) | Ver seção 3 (fronteira crítica que desbloqueia OCE-66) |
| `projeto_entrega` | `telas/projeto/Entrega*.jsx` | Adaptar | **Substituída / Portar** | `#/revisao` Review Center (OCE-71) e M10 (OCE-75) | Revisão e prévia 480p ficam no Review Center; entrega/publicação separadas por autorização |
| `vozes_gerar` | `telas/vozes/Gerar.jsx`, `Blocos.jsx`, `VozApi.jsx` | Adaptar | **Portar** (sem OmniVoice) | `#/morph/voz` (OCE-59) | Apenas provedores autorizados (Fish Audio, Google, importada); sem voz local |
| `vozes_biblioteca` | `telas/vozes/Biblioteca.jsx`, `NovaVoz.jsx`, `VitrinePro.jsx` | Excluída por decisão | **Excluída por decisão** | n/a (OCE-46, OCE-59) | Biblioteca local servia ao OmniVoice; `VitrinePro.jsx` é da versão paga |
| `estilos` | `telas/Estilos.jsx`, `estilos/*` | Disponível | **Portar + fronteira isolada na amostra** | `#/morph/biblioteca` Creative Library (OCE-63, OCE-64) | Metadados e filtros portados; amostras reais exibidas como mídia renderizada/sandbox |
| `estilos_extras` | `telas/estilos_extras/*` (`CriarEstilo.jsx`, `Importar.jsx`, `KitEstilo.jsx`) | Experimental / Adaptar | **Portar** | `#/morph/biblioteca` Studio Lab (OCE-65) | Experimentos isolados de estilo/versão com promoção explícita ao catálogo |
| `bibliotecas` | `telas/bibliotecas/*` (`Motores.jsx`, `Sons.jsx`, `Repos.jsx`) | Adaptar / Excluída | **Portar parcial** (`Sons`) / **Excluída** (`Repos`) | `#/morph/biblioteca` (OCE-63) | Sons/efeitos portados; `Repos.jsx` (`git ls-remote`) e vitrine excluídos |
| `conexoes` | `telas/Conexoes.jsx`, `conexoes/*` (chaves e serviços) | Adaptar / Bloqueada | **Portar** (sem extensão/AI33/HeyGen) | Centro de conexões (OCE-55) | Presets e saúde de provedores portados; extensão (`FlowPassos`) bloqueada (D-07) |
| `conexoes_cerebros` | `telas/conexoes/Cerebros*.jsx` | Adaptar | **Portar** | Centro de conexões / Standalone (OCE-54, OCE-55) | Presets por CLI oficial (`claude`, `codex`, `agy`) e limites de uso |
| `inteligencia` | `telas/cerebro/*` (`Cerebro.jsx`, `Inteligencia.jsx`, `Funcoes.jsx`) | Adaptar | **Portar** | Presets por etapa (OCE-55) | Mapeamento de modelo principal/reserva por etapa |
| `oraculo` | `telas/oraculo/*` (`Carteira.jsx`, `Calendario.jsx`, `Analise.jsx`, `Notas.jsx`, `Logins.jsx`) | Redundante | **Substituída por módulo TARS** | `#/canais` Channel Manager (OCE-56), DNA (OCE-57), Intelligence (OCE-74) | TARS-BRAIN e Channel Manager são a fonte de verdade; logins no PC não são importados |
| `aprendeu` | `telas/aprendeu/*` (`Aprendeu.jsx`, `Ensinar.jsx`, `Regra.jsx`) | Adaptar | **Portar** | Creative Memory (OCE-72) | Regras adaptadas para exigir escopo e aprovação antes de promover |
| `fila_navegador` | `telas/fila/*` (`Fila.jsx`, `Navegador.jsx`) | Bloqueada | **Bloqueada** | n/a (D-07) | Depende da extensão de navegador bloqueada na 1.0 |
| `geracao_ia` | `telas/geracao_ia/*` | Experimental / Bloqueada | **Bloqueada / Substituída** | AXIS via Whisk/Flow (OCE-55) | Sem geração por extensão nem gasto não autorizado |
| `novo_animado` | `telas/projeto/NovoAnimado.jsx` (`palito-historia`) | Experimental | **Montar isolado** (fora da 1.0) | Experimental (OCE-63) | Motor usa `three.js` (MIT) + código proprietário com autorização; se ativado futuramente, montar em fronteira isolada |
| `cidade` | `telas/cidade/*` (Cidade Pandora, sprites em `elenco/`) | Experimental | **Excluída da 1.0** (se ativada, montar isolado) | Fora da 1.0 salvo decisão | Usa sprites próprios da marca externa e mapas NASA GIBS/Mapillary; não portar na 1.0 |
| `mapa_extras` | `telas/mapa/*` (`EmBreve.jsx`, `Paga.jsx`, `Turbo*.jsx`, `vitrineDados.js`) | Indisponível / Bloqueada | **Excluída por decisão** | n/a | Vitrine e divulgação da versão paga; `vitrineDados.js` excluído na importação |
| `guia` | `telas/guia/*` | Redundante | **Substituída por módulo TARS** | `docs/morph/` + `LeitorMarkdown` | Documentação técnica própria do MORPH substitui o guia embutido |
| `ajustes` | `telas/ajustes/*` (`Geral.jsx`, `Sobre.jsx`, `Suporte.jsx`, `PegarLeve.jsx`) | Adaptar / Excluída | **Portar parcial** (`Sobre` → Proveniência) / **Excluída** (`Suporte`) | `#/morph/proveniencia` (OCE-52) e `#/morph/render` (OCE-68) | `Sobre.jsx` vira esta página técnica de proveniência e licenças; `Suporte.jsx`, `conserto` e atualizador excluídos (D-08) |
| `marlene` | `telas/Marlene.jsx` | Excluída por decisão | **Excluída por decisão** | n/a (OCE-46) | Abria site externo de terceiros (`marleneia.vercel.app`); nunca portar |

## 3. Fronteira específica para OCE-66 (Timeline, Storyboard e Blocos)

A entrega **OCE-66** (M07) depende desta decisão para não duplicar código nem vazar dependências externas para o shell principal:

1. **Documento único e vistas (`Portar`)**: as três vistas (`timeline` multitrilha, `storyboard` e `blocos`) operam sobre o mesmo modelo de documento e histórico de revisões (`OCE-67`), implementadas em componentes React + TypeScript nativos do Dashboard TARS com tokens `--morph` e atalhos acessíveis. As regras de integridade da timeline (quadros inteiros, sem sobreposição na trilha, travamento de trilha, limites de mídia) permanecem no servidor/contrato compartilhado, preservando a lógica de `linha.py`.
2. **Prévia visual e renderização de cenas HTML/GSAP (`Montar isolado`)**: cenas baseadas em `motor_html` (`GSAP`, `opentype.js`, `simplex-noise`) ou pré-visualizações de movimento nunca executam scripts de pacotes de terceiros dentro da árvore React principal do Dashboard. A prévia usa o fluxo MP4 480p do servidor/Render Farm ou, quando houver prévia interativa de pacote, um `iframe` com `sandbox` isolado e origem restrita, mantendo o GSAP fora do `web/package.json`.
3. **Sem marca externa**: nenhum identificador, componente, asset visual ou texto de `interface/` do repositório de origem entra nos arquivos de `web/` fora da página técnica `#/morph/proveniencia`.

/**
 * Inventário canônico de proveniência, licenças e fronteiras de UI do Motor MORPH (OCE-52).
 *
 * ÚNICO módulo de dados autorizado na interface web a referenciar os identificadores
 * técnicos da origem externa (repositório, commit, licença original e itens excluídos),
 * mantendo o restante da UI 100% isolado sob a identidade MORPH Studio / Dashboard TARS.
 * Lacunas não declaradas em `engine/motor-morph/LICENCAS.md` são marcadas como
 * `desconhecida`, nunca inventadas.
 */

export type CategoriaInventario =
  | 'estilo_motion'
  | 'biblioteca_navegador'
  | 'programa_e_guias'
  | 'vitrine_midia_vozes'
  | 'dependencia_instalador'
  | 'auditoria_adicional';

export type SituacaoComponente =
  | 'importado'
  | 'importado_renomeado'
  | 'fora_do_git'
  | 'excluido'
  | 'bloqueado'
  | 'experimental';

export type TipoAvisoObrigatorio = 'gpl' | 'gsap' | 'cc_by' | 'lacuna';

export interface OrigemExternaInfo {
  repositorio: string;
  nomeOrigem: string;
  versao: string;
  commit: string;
  commitsAnteriores: readonly string[];
  criador: string;
  canalCriador: string;
  copyright: string;
  arquivosNaOrigem: number;
  licencaPropriaResumo: string;
  decisaoUso: string;
  documentosLegais: readonly string[];
}

export interface AvisoLegal {
  id: string;
  tipo: TipoAvisoObrigatorio;
  titulo: string;
  licenca: string;
  resumo: string;
  evidencia: string;
}

export interface ItemInventarioLicenca {
  id: string;
  categoria: CategoriaInventario;
  nome: string;
  origem: string;
  licenca: string;
  licencaCompleta: boolean;
  lacunaLicenca?: string;
  situacao: SituacaoComponente;
  observacao: string;
  assetsDeclarados?: string;
}

export interface ResumoFronteiraTela {
  estrategia: 'Portar' | 'Montar isolado' | 'Portar + fronteira isolada na prévia' | 'Substituída por módulo TARS' | 'Excluída / Bloqueada';
  telas: string;
  regra: string;
}

export const origemExternaMorph: OrigemExternaInfo = {
  repositorio: 'https://github.com/Suaviiiii/PANDORA-Studio',
  nomeOrigem: 'PANDORA Gratuito',
  versao: '1.0.2 (2026-12-11)',
  commit: '8ea525b62651d3cd618de88edeed20f969befdf6',
  commitsAnteriores: ['b46d1bc (1.0.1)', '0f12932 (1.0.0)'],
  criador: 'Suavi (github.com/Suaviiiii)',
  canalCriador: 'youtube.com/@SidSuavi',
  copyright: 'Copyright (C) 2026 Suavi',
  arquivosNaOrigem: 1399,
  licencaPropriaResumo:
    'Uso, estudo e modificação livres (inclusive para vídeos monetizados). Compartilhamento gratuito exige vídeo explicativo prévio marcando @SidSuavi, mantendo LICENSE.md intacto. Redistribuição paga é proibida. Nome, logotipo e mascote (Pandorinha) pertencem ao criador original.',
  decisaoUso:
    'Decisão D-01: uso estritamente privado e interno no repositório privado do Samuel; compartilhamento público ou entrega a terceiros permanece bloqueado. Identidade externa restrita a esta página técnica e aos avisos legais intactos em engine/motor-morph/.',
  documentosLegais: [
    'engine/motor-morph/LICENSE.md',
    'engine/motor-morph/LICENCAS.md',
    'engine/motor-morph/licencas/MIT.md',
    'engine/motor-morph/licencas/Apache-2.0.txt',
    'engine/motor-morph/licencas/GSAP.md',
    'engine/motor-morph/MANIFESTO.json',
  ],
};

export const avisosLegaisMorph: readonly AvisoLegal[] = [
  {
    id: 'aviso-ffmpeg-gpl',
    tipo: 'gpl',
    titulo: 'FFmpeg em processo separado (GPL-3.0 / GPLv3+)',
    licenca: 'GPL-3.0 / GPLv3+',
    resumo:
      'O FFmpeg não entra no repositório git. É executado apenas como programa separado (CLI). No SamPC foi verificado o build estático full_build de www.gyan.dev (2023-09-07) com --enable-gpl --enable-version3 --enable-libx264, cuja licença efetiva é GPLv3+. Se houver redistribuição futura de binários, aplicam-se as obrigações da GPLv3+ (aviso de licença, direitos autorais e código-fonte correspondente). O componente RVM (GPL-3.0, recorte de pessoas) pertence às funções pagas e não foi importado.',
    evidencia: 'engine/motor-morph/LICENCAS.md (seção Avisos) e docs/morph/31-validacao-vertical-9x16.md',
  },
  {
    id: 'aviso-gsap',
    tipo: 'gsap',
    titulo: 'GSAP 3.14.2 e plugins (licença própria fora do git)',
    licenca: 'GSAP Standard No Charge License',
    resumo:
      'gsap.min.js, DrawSVGPlugin.min.js, MotionPathPlugin.min.js e SplitText.min.js não fazem parte do repositório git e não entram no bundle web do Dashboard. São provisionados externamente via npm (gsap@3.14.2) apenas no motor HTML isolado. Grátis inclusive para uso comercial, porém proibido em ferramenta que concorra com o construtor visual da dona da biblioteca; reler engine/motor-morph/licencas/GSAP.md antes de qualquer uso além do privado interno.',
    evidencia: 'engine/motor-morph/licencas/GSAP.md e .gitignore',
  },
  {
    id: 'aviso-cc-by',
    tipo: 'cc_by',
    titulo: 'Crédito obrigatório em áudio e amostras CC BY 4.0',
    licenca: 'Creative Commons Atribuição 4.0 (CC BY 4.0)',
    resumo:
      'Trilhas musicais de Kevin MacLeod (incompetech.com) — incluindo "Carefree", "Morning" (presente apenas na vitrine Pro excluída) e faixas baixadas quando o vídeo pede trilha automática — exigem crédito explícito na descrição do vídeo. As 10 vozes prontas do conjunto FLEURS do Google (Conneau et al., 2022, CC BY 4.0) foram excluídas por decisão (D-05) junto com o OmniVoice.',
    evidencia: 'engine/motor-morph/LICENCAS.md (seções Vozes, Músicas e Avisos)',
  },
  {
    id: 'aviso-lacunas',
    tipo: 'lacuna',
    titulo: 'Lacunas de licença declaradas como desconhecidas',
    licenca: 'desconhecida',
    resumo:
      'Itens sem texto ou identificador inequívoco em LICENCAS.md ficam marcados como desconhecidos, sem extrapolação: DirectML.dll (listada apenas como "redistribuível" da Microsoft), lista agrupada PyPI (requests, pillow, numpy, psutil, soundfile, pyloudnorm, num2words, yt-dlp sem atribuição individual na tabela), GroundingDINO / SAM 2 (ausentes de LICENCAS.md e bloqueados) e fontes do Windows referenciadas por nome em pandora.arquivo e pandora.webdoc.',
    evidencia: 'Auditoria direta sobre engine/motor-morph/LICENCAS.md e docs/morph/04-matriz-funcionalidades.md',
  },
];

export const inventarioLicencasMorph: readonly ItemInventarioLicenca[] = [
  // ---- 1. Estilos de motion que vão junto (18 pacotes) ----
  {
    id: 'code2mp4.brutalist',
    categoria: 'estilo_motion',
    nome: 'code2mp4.brutalist',
    origem: 'code2mp4/code2mp4 · motion-systems/brutalist/MOTION.md',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Inter Tight e JetBrains Mono em assets/OFL-*.txt)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'InterTight-400.ttf, InterTight-900.ttf, JetBrainsMono-400.ttf, JetBrainsMono-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em motion_pacotes/code2mp4.brutalist/assets/.',
  },
  {
    id: 'code2mp4.cinematic',
    categoria: 'estilo_motion',
    nome: 'code2mp4.cinematic',
    origem: 'code2mp4/code2mp4 · motion-systems/cinematic/MOTION.md',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Cormorant Garamond, Inter e JetBrains Mono)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Cormorant-400.ttf, Cormorant-400i.ttf, Cormorant-600.ttf, Inter-300.ttf, JetBrainsMono-400.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'code2mp4.editorial',
    categoria: 'estilo_motion',
    nome: 'code2mp4.editorial',
    origem: 'code2mp4/code2mp4 · motion-systems/editorial/MOTION.md',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes JetBrains Mono, Playfair Display e Source Serif 4)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'JetBrainsMono-400.ttf, Playfair-400.ttf, Playfair-400i.ttf, Playfair-700.ttf, SourceSerif4-400.ttf, SourceSerif4-400i.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'code2mp4.orbital',
    categoria: 'estilo_motion',
    nome: 'code2mp4.orbital',
    origem: 'code2mp4/code2mp4 · motion-systems/orbital (Space / Orbital)',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Barlow e Barlow Semi Condensed)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Barlow-300.ttf, Barlow-400.ttf, BarlowSemiCondensed-500.ttf, BarlowSemiCondensed-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'code2mp4.organic',
    categoria: 'estilo_motion',
    nome: 'code2mp4.organic',
    origem: 'code2mp4/code2mp4 · motion-systems/organic (Nature / Organic)',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Inter e Lora)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-500.ttf, Lora-400.ttf, Lora-400i.ttf, Lora-600.ttf, Lora-600i.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'code2mp4.tech',
    categoria: 'estilo_motion',
    nome: 'code2mp4.tech',
    origem: 'code2mp4/code2mp4 · motion-systems/tech (Tech / Terminal)',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Inter e JetBrains Mono)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-400.ttf, JetBrainsMono-400.ttf, JetBrainsMono-500.ttf, JetBrainsMono-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'code2mp4.warm-soft',
    categoria: 'estilo_motion',
    nome: 'code2mp4.warm-soft',
    origem: 'code2mp4/code2mp4 · motion-systems/warm-soft (Warm & Soft)',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Inter e Quicksand)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-400.ttf, Inter-500.ttf, Quicksand-500.ttf, Quicksand-600.ttf, Quicksand-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'herk.vox-explainer',
    categoria: 'estilo_motion',
    nome: 'herk.vox-explainer',
    origem: 'nateherkai/herk-edit-kit · style-library/01-vox-explainer + video-projects/teste-estilos-short',
    licenca: 'MIT (código do kit); SIL OFL (fontes Fraunces, Archivo e Caveat)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Archivo-700.ttf, Archivo-900.ttf, Caveat-700.ttf, Fraunces-300.ttf, Fraunces-900.ttf, Fraunces-900i.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'hyperframes.vignelli',
    categoria: 'estilo_motion',
    nome: 'hyperframes.vignelli',
    origem: 'heygen-com/hyperframes · registry/examples/vignelli',
    licenca: 'Apache-2.0 (código); SIL OFL (fonte Inter)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-800.ttf',
    observacao: 'Binário .ttf excluído do git; aviso OFL-inter.txt preservado.',
  },
  {
    id: 'hyperframes.warm-grain',
    categoria: 'estilo_motion',
    nome: 'hyperframes.warm-grain',
    origem: 'heygen-com/hyperframes · registry/examples/warm-grain',
    licenca: 'Apache-2.0 (código); SIL OFL (fontes Inter e Outfit)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-400.ttf, Inter-600.ttf, Inter-700.ttf, Outfit-300.ttf, Outfit-400.ttf, Outfit-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'lemo.archive-lighttable',
    categoria: 'estilo_motion',
    nome: 'lemo.archive-lighttable',
    origem: 'lemomo-ai/lemo-opuscar · styles/archive-lighttable',
    licenca: 'MIT (código); SIL OFL (fontes IBM Plex Mono, Sans e Serif)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'IBMPlexMono-400.ttf, IBMPlexMono-500.ttf, IBMPlexSans-400.ttf, IBMPlexSans-500.ttf, IBMPlexSerif-500.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'lemo.kino-montage',
    categoria: 'estilo_motion',
    nome: 'lemo.kino-montage',
    origem: 'lemomo-ai/lemo-opuscar · styles/kino-montage',
    licenca: 'MIT (código); SIL OFL (fontes Oswald e Space Mono)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Oswald-500.ttf, Oswald-700.ttf, SpaceMono-700.ttf',
    observacao: 'Binários .ttf excluídos do git; avisos OFL preservados em assets/.',
  },
  {
    id: 'lemo.satellite-briefing',
    categoria: 'estilo_motion',
    nome: 'lemo.satellite-briefing',
    origem: 'lemomo-ai/lemo-opuscar · styles/satellite-briefing',
    licenca: 'MIT (código); SIL OFL (fontes Barlow, Barlow Condensed, IBM Plex Mono, Noto Serif)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Barlow-500.ttf, Barlow-600.ttf, BarlowC-300.ttf, BarlowC-500.ttf, NotoSerif-600.ttf, PlexMono-500.ttf',
    observacao: 'Binários .ttf excluídos do git; LICENSE-lemo-opuscar.txt e OFL-*.txt preservados.',
  },
  {
    id: 'mg15.02-line-art',
    categoria: 'estilo_motion',
    nome: 'mg15.02-line-art',
    origem: 'Vincentwei1021/mg-styles-15 · demos/02-line-art',
    licenca: 'MIT (código); SIL OFL (fonte Cormorant Garamond)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'CormorantGaramond-VF.ttf',
    observacao: 'Binário .ttf excluído do git; OFL-cormorantgaramond.txt preservado.',
  },
  {
    id: 'mg15.06-collage',
    categoria: 'estilo_motion',
    nome: 'mg15.06-collage',
    origem: 'Vincentwei1021/mg-styles-15 · demos/06-collage',
    licenca: 'MIT (código e texturas); SIL OFL (Anton, Bebas Neue, IBM Plex Mono, Instrument Serif); Domínio público (NASA)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Anton-Regular.ttf, BebasNeue-Regular.ttf, IBMPlexMono-Medium.ttf, IBMPlexMono-SemiBold.ttf, InstrumentSerif-Italic.ttf, InstrumentSerif-Regular.ttf; imagens NASA',
    observacao: 'Binários .ttf e imagens raster excluídos do git; OFL-*.txt preservados.',
  },
  {
    id: 'mg15.12-aurora-glass',
    categoria: 'estilo_motion',
    nome: 'mg15.12-aurora-glass',
    origem: 'Vincentwei1021/mg-styles-15 · demos/12-aurora-glass',
    licenca: 'MIT (código); SIL OFL (fontes Inter e Sora)',
    licencaCompleta: true,
    situacao: 'importado',
    assetsDeclarados: 'Inter-VF.ttf, Sora-VF.ttf',
    observacao: 'Binários .ttf excluídos do git; OFL-inter.txt e OFL-sora.txt preservados.',
  },
  {
    id: 'pandora.arquivo',
    categoria: 'estilo_motion',
    nome: 'pandora.arquivo (importado como motor_morph.arquivo)',
    origem: 'criação própria do PANDORA (código e arte próprios)',
    licenca: 'Própria (LICENSE.md); fontes do sistema Windows por nome (licença local não embutida)',
    licencaCompleta: false,
    lacunaLicenca: 'Fontes do sistema Windows referenciadas apenas por nome; sem arquivo de licença embutido no pacote.',
    situacao: 'importado_renomeado',
    observacao: 'Renomeado na importação; prefixo mapeado para catálogo MORPH na Creative Library.',
  },
  {
    id: 'pandora.webdoc',
    categoria: 'estilo_motion',
    nome: 'pandora.webdoc (importado como motor_morph.webdoc)',
    origem: 'criação própria do PANDORA (código e arte próprios)',
    licenca: 'Própria (LICENSE.md); fontes do sistema Windows por nome (licença local não embutida)',
    licencaCompleta: false,
    lacunaLicenca: 'Fontes do sistema Windows referenciadas apenas por nome; sem arquivo de licença embutido no pacote.',
    situacao: 'importado_renomeado',
    observacao: 'Renomeado na importação; prefixo mapeado para catálogo MORPH na Creative Library.',
  },

  // ---- 2. Bibliotecas de navegador ----
  {
    id: 'lib-opentype',
    categoria: 'biblioteca_navegador',
    nome: 'opentype.js (com tiny-inflate)',
    origem: 'github.com/opentypejs/opentype.js e github.com/foliojs/tiny-inflate (motion_pacotes/_vendor/lib/opentype.mjs)',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'importado',
    observacao: 'Uso restrito ao renderizador de motion HTML.',
  },
  {
    id: 'lib-simplex-noise',
    categoria: 'biblioteca_navegador',
    nome: 'simplex-noise',
    origem: 'Copyright (c) 2024 Jonas Wagner (motion_pacotes/_vendor/lib/simplex-noise.js)',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'importado',
    observacao: 'Uso restrito ao renderizador de motion HTML.',
  },
  {
    id: 'lib-comum-pandora',
    categoria: 'biblioteca_navegador',
    nome: '_comum/pandora.js (importado como _comum/motor_morph.js)',
    origem: 'PANDORA Gratuito · Suavi (motion_pacotes/_comum/)',
    licenca: 'Própria (LICENSE.md)',
    licencaCompleta: true,
    situacao: 'importado_renomeado',
    observacao: 'Biblioteca auxiliar dos pacotes de motion HTML, renomeada no importador.',
  },
  {
    id: 'lib-gsap',
    categoria: 'biblioteca_navegador',
    nome: 'GSAP 3.14.2 e plugins (DrawSVGPlugin, MotionPathPlugin, SplitText)',
    origem: 'npmjs.com/package/gsap (motion_pacotes/_vendor/)',
    licenca: 'GSAP Standard No Charge License (licencas/GSAP.md)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Excluído do git e do bundle do Dashboard; baixado via npm no provisionamento do motor HTML.',
  },

  // ---- 3. Dentro do programa e textos adaptados ----
  {
    id: 'prog-omnivoice',
    categoria: 'programa_e_guias',
    nome: 'Motor de voz omnivoice_motor/ (código k2-fsa/OmniVoice)',
    origem: 'github.com/k2-fsa/OmniVoice',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Excluído por decisão do spec e D-03/D-05; remoção validada por teste em server/test/morph-omnivoice.test.ts.',
  },
  {
    id: 'prog-palito-historia',
    categoria: 'programa_e_guias',
    nome: 'História de palito (motores/palito-historia/motor/)',
    origem: 'Código do dono dos motores (com autorização); three.js r170; fontes Open Sans, Kalam, JetBrains Mono, Inter, Oswald',
    licenca: 'Autorização do dono (código do motor) · MIT (three.js r170) · SIL OFL 1.1 (fontes)',
    licencaCompleta: true,
    situacao: 'experimental',
    observacao: 'Classificado experimental na matriz (F18); fora do caminho crítico da 1.0 e deve rodar isolado caso ativado.',
  },
  {
    id: 'prog-interface-nova',
    categoria: 'programa_e_guias',
    nome: 'Interface montada (pandora/web/nova e interface/src)',
    origem: 'PANDORA Gratuito + React, React DOM, Motion e lucide-react',
    licenca: 'Própria (LICENSE.md) · MIT (React, React DOM, Motion) · ISC (lucide-react)',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Interface original excluída na importação; substituída nativamente pelo Dashboard TARS.',
  },
  {
    id: 'prog-fontes-interface',
    categoria: 'programa_e_guias',
    nome: 'Fontes da interface e do Oráculo (Pinyon Script e Plus Jakarta Sans)',
    origem: 'interface/src/estilo/marca/',
    licenca: 'SIL OFL 1.1',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Excluídas junto com interface/ e binários .ttf; Dashboard TARS usa Inter Variable.',
  },
  {
    id: 'prog-archify',
    categoria: 'programa_e_guias',
    nome: 'Desenho interativo do pipeline (docs/pipeline-geral.html · Archify 3.3.4)',
    origem: 'github.com/tt-a1i/archify (Copyright (c) 2026 tt-a1i, 2025 Cocoon AI) + fonte JetBrains Mono',
    licenca: 'Apache-2.0 (Archify) · SIL OFL 1.1 (JetBrains Mono) · Própria (texto/desenho)',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Excluído junto com docs/ do motor externo (OCE-59).',
  },
  {
    id: 'texto-humanizer',
    categoria: 'programa_e_guias',
    nome: 'guias/roteiro/humanizar.md (adaptado de Humanizer v3.1.0)',
    origem: 'github.com/blader/humanizer (Siqi Chen)',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'importado',
    observacao: 'Referência editorial importada; guardrails de roteiro do TARS-BRAIN prevalecem.',
  },
  {
    id: 'texto-ecc',
    categoria: 'programa_e_guias',
    nome: 'guias/roteiro/escrita-com-voz.md (adaptado de ECC)',
    origem: 'Projeto ECC · article-writing e brand-voice (affaan-m)',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'importado',
    observacao: 'Referência editorial importada; guardrails de roteiro do TARS-BRAIN prevalecem.',
  },

  // ---- 4. Demonstrações Pro (vitrine), músicas e vozes ----
  {
    id: 'vitrine-copia-estilo',
    categoria: 'vitrine_midia_vozes',
    nome: 'vitrine: copia-de-estilo.mp4 e copia-de-estilo-cenas.jpg',
    origem: 'pandora/web/vitrine/ · trechos YouTube (Bloodborne: FightinCowboy e Prodigious) + trilha "Morning" (Kevin MacLeod)',
    licenca: 'Fora da LICENSE.md (demonstração Pro não reaproveitável) · CC BY 4.0 (trilha "Morning")',
    licencaCompleta: true,
    situacao: 'bloqueado',
    observacao: 'Excluído da importação e do git; não pode ser reaproveitado.',
  },
  {
    id: 'vitrine-exemplo-corte',
    categoria: 'vitrine_midia_vozes',
    nome: 'vitrine: exemplo-corte.mp4',
    origem: 'pandora/web/vitrine/ · trecho de fala e imagem de Richard Rasmussen',
    licenca: 'Fora da LICENSE.md (demonstração Pro; fala/imagem de terceiros)',
    licencaCompleta: true,
    situacao: 'bloqueado',
    observacao: 'Excluído da importação e do git.',
  },
  {
    id: 'vitrine-mascote-quadros',
    categoria: 'vitrine_midia_vozes',
    nome: 'vitrine: mascote-poses.jpg (Pandorinha), blocos-1.jpg, blocos-2.jpg, reconstrucao-3d.jpg',
    origem: 'pandora/web/vitrine/ · personagem Pandorinha e quadros dos motores Pro',
    licenca: 'Marca/mascote reservados ao criador · motores/peças com autorização restrita ao dono (fora da LICENSE.md)',
    licencaCompleta: true,
    situacao: 'bloqueado',
    observacao: 'Excluídos da importação e do git; mascote nunca aparece fora desta nota técnica.',
  },
  {
    id: 'vitrine-motores-pro',
    categoria: 'vitrine_midia_vozes',
    nome: 'vitrine: motores/palito-historia.mp4 e quadros de motores/ (Biblioteca de Shorts, Blocos 3D, Documentário 3D)',
    origem: 'pandora/web/vitrine/motores/',
    licenca: 'Fora da LICENSE.md (motores, personagens e cenários do dono dos motores)',
    licencaCompleta: true,
    situacao: 'bloqueado',
    observacao: 'Excluídos da importação e do git; código dos motores Pro não vem na versão pública.',
  },
  {
    id: 'musica-kevin-macleod',
    categoria: 'vitrine_midia_vozes',
    nome: 'Trilhas de Kevin MacLeod ("Carefree" no vídeo 19 e faixas automáticas de musica_online.py)',
    origem: 'incompetech.com (Kevin MacLeod)',
    licenca: 'Creative Commons Atribuição 4.0 (CC BY 4.0)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Crédito obrigatório na descrição do vídeo sempre que o programa baixar ou usar uma faixa.',
  },
  {
    id: 'vozes-fleurs',
    categoria: 'vitrine_midia_vozes',
    nome: 'pacotes/vozes-prontas.zip (10 amostras FLEURS)',
    origem: 'Google FLEURS (Conneau et al., 2022 · huggingface.co/datasets/google/fleurs)',
    licenca: 'Creative Commons Atribuição 4.0 (CC BY 4.0)',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Excluído por decisão D-05 (servia apenas à clonagem OmniVoice).',
  },

  // ---- 5. Baixado pelo instalador, das fontes oficiais (18 itens) ----
  {
    id: 'inst-python',
    categoria: 'dependencia_instalador',
    nome: 'Python 3.12 (pacote oficial python.org no NuGet)',
    origem: 'nuget.org/packages/python',
    licenca: 'PSF-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Provisionado em pasta isolada fora do git.',
  },
  {
    id: 'inst-pytorch',
    categoria: 'dependencia_instalador',
    nome: 'PyTorch + torchvision + torchaudio (CUDA 12.8 / ROCm 7.2.1; cu126 no SamPC)',
    origem: 'download.pytorch.org · repo.radeon.com',
    licenca: 'BSD-3-Clause',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Provisionado nos venvs isolados de baseline/SamPC.',
  },
  {
    id: 'inst-ffmpeg',
    categoria: 'dependencia_instalador',
    nome: 'FFmpeg 7.1 (gyan.dev via imageio-ffmpeg) e FFmpeg SamPC (2023-09-07 full_build)',
    origem: 'pypi.org/project/imageio-ffmpeg · www.gyan.dev',
    licenca: 'GPL-3.0 (GPLv3+ no build SamPC com --enable-gpl --enable-version3 --enable-libx264)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Programa separado executado apenas via CLI; sem redistribuição de binários.',
  },
  {
    id: 'inst-nodejs',
    categoria: 'dependencia_instalador',
    nome: 'Node.js 22 LTS',
    origem: 'nodejs.org',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Runtime do Dashboard e do renderizador HTML.',
  },
  {
    id: 'inst-pywebview',
    categoria: 'dependencia_instalador',
    nome: 'pywebview 6.2.1 (pythonnet 3.2.1, clr_loader, proxy_tools, bottle, cffi, pycparser)',
    origem: 'pypi.org/project/pywebview',
    licenca: 'BSD-3-Clause (pywebview, pycparser) · MIT (pythonnet, clr_loader, proxy_tools, bottle) · MIT-0 (cffi)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Usado apenas na janela standalone original; não usado no Dashboard TARS.',
  },
  {
    id: 'inst-puppeteer',
    categoria: 'dependencia_instalador',
    nome: 'puppeteer-core',
    origem: 'npmjs.com/package/puppeteer-core',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Motor HTML de renderização de cenas.',
  },
  {
    id: 'inst-playwright',
    categoria: 'dependencia_instalador',
    nome: 'playwright-core 1.65.1',
    origem: 'github.com/microsoft/playwright · npmjs.com/package/playwright-core',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Automação headless do motor HTML.',
  },
  {
    id: 'inst-chromium',
    categoria: 'dependencia_instalador',
    nome: 'Chrome sem janela do Playwright 1.65.1 (chromium-headless-shell)',
    origem: 'playwright.azureedge.net',
    licenca: 'BSD-3-Clause (Chromium) + Apache-2.0 (Playwright)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Grava as cenas dos estilos de motion em ambiente isolado.',
  },
  {
    id: 'inst-transformers',
    categoria: 'dependencia_instalador',
    nome: 'transformers, huggingface_hub, accelerate',
    origem: 'pypi.org',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Dependências Python de inferência local.',
  },
  {
    id: 'inst-easyocr',
    categoria: 'dependencia_instalador',
    nome: 'EasyOCR + pesos (craft, latin_g2)',
    origem: 'github.com/JaidedAI/EasyOCR',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Omitido no baseline por opção; não entra no git.',
  },
  {
    id: 'inst-facenet',
    categoria: 'dependencia_instalador',
    nome: 'facenet-pytorch (MTCNN) + pesos',
    origem: 'pypi.org/project/facenet-pytorch',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Omitido no baseline por opção; não entra no git.',
  },
  {
    id: 'inst-opencv',
    categoria: 'dependencia_instalador',
    nome: 'opencv-python + opencv_zoo YuNet e NanoDet-Plus',
    origem: 'github.com/opencv/opencv_zoo',
    licenca: 'Apache-2.0 (OpenCV, NanoDet) · MIT (YuNet)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Pesos baixados fora do git com verificação de SHA-256.',
  },
  {
    id: 'inst-onnxruntime-directml',
    categoria: 'dependencia_instalador',
    nome: 'onnxruntime-directml 1.24.4 (e DirectML.dll)',
    origem: 'pypi.org/project/onnxruntime-directml',
    licenca: 'MIT (ONNX Runtime) · DirectML.dll Microsoft: desconhecida (declarada apenas como redistribuível)',
    licencaCompleta: false,
    lacunaLicenca: 'LICENCAS.md não traz o identificador SPDX nem os termos de redistribuição da DirectML.dll da Microsoft.',
    situacao: 'fora_do_git',
    observacao: 'Telemetria desligada no código do motor; omitida no baseline.',
  },
  {
    id: 'inst-omnivoice-modelo',
    categoria: 'dependencia_instalador',
    nome: 'OmniVoice (código k2-fsa) + modelo k2-fsa/OmniVoice',
    origem: 'huggingface.co/k2-fsa/OmniVoice',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'excluido',
    observacao: 'Excluído do instalador e do download de modelos na OCE-59.',
  },
  {
    id: 'inst-whisper',
    categoria: 'dependencia_instalador',
    nome: 'Whisper large-v3-turbo e small',
    origem: 'huggingface.co/openai',
    licenca: 'MIT',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Tempos de palavra em GPU/CPU fora do git.',
  },
  {
    id: 'inst-siglip2',
    categoria: 'dependencia_instalador',
    nome: 'SigLIP 2 base (google/siglip2-base-patch16-224)',
    origem: 'huggingface.co/google/siglip2-base-patch16-224',
    licenca: 'Apache-2.0',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Juiz visual local fora do git.',
  },
  {
    id: 'inst-pypi-agrupado',
    categoria: 'dependencia_instalador',
    nome: 'requests, pillow, numpy, psutil, soundfile, pyloudnorm, num2words, yt-dlp',
    origem: 'pypi.org',
    licenca: 'Apache/MIT/BSD/HPND/Unlicense (agrupada na origem; licença individual por pacote desconhecida em LICENCAS.md)',
    licencaCompleta: false,
    lacunaLicenca: 'LICENCAS.md declara a lista de licenças de forma agregada sem mapear qual licença pertence a cada um dos 8 pacotes.',
    situacao: 'fora_do_git',
    observacao: 'Bibliotecas Python do requirements.txt fora do git.',
  },
  {
    id: 'inst-gsap',
    categoria: 'dependencia_instalador',
    nome: 'GSAP 3.14.2 e plugins (instalador npm)',
    origem: 'npmjs.com/package/gsap',
    licenca: 'GSAP Standard No Charge License (licencas/GSAP.md)',
    licencaCompleta: true,
    situacao: 'fora_do_git',
    observacao: 'Só na versão gratuita (a paga já trazia embutido); fora do git.',
  },

  // ---- 6. Auditoria adicional e travas pagas ----
  {
    id: 'aud-rvm',
    categoria: 'auditoria_adicional',
    nome: 'RVM (Robust Video Matting · recorte de pessoas)',
    origem: 'Auditoria M01 (07-proveniencia-e-licencas.md)',
    licenca: 'GPL-3.0',
    licencaCompleta: true,
    situacao: 'bloqueado',
    observacao: 'Pertence às funções pagas; não importado e fora da 1.0.',
  },
  {
    id: 'aud-groundingdino-sam2',
    categoria: 'auditoria_adicional',
    nome: 'GroundingDINO e SAM 2 (gpu/mapa_obra_gpu.py)',
    origem: 'Auditoria M01 (04-matriz-funcionalidades.md · F62)',
    licenca: 'desconhecida',
    licencaCompleta: false,
    lacunaLicenca: 'Não listados em LICENCAS.md; dependem de auditoria dedicada caso F62 seja desbloqueada.',
    situacao: 'bloqueado',
    observacao: 'Classificados como Bloqueada na matriz da M01.',
  },
];

export const resumoFronteirasTelasMorph: readonly ResumoFronteiraTela[] = [
  {
    estrategia: 'Portar',
    telas: 'projetos, projeto_ideia, projeto_plano, projeto_voz, projeto_audio, vozes_gerar, estilos_extras, conexoes, conexoes_cerebros, inteligencia, aprendeu, ajustes (Geral)',
    regra: 'Implementação nativa em React + TypeScript com tokens TARS (--morph) falando apenas com /api/morph/*; nunca copiar JSX/CSS externo nem falar com a porta 4330.',
  },
  {
    estrategia: 'Portar + fronteira isolada na prévia',
    telas: 'projeto_producao, projeto_direcao, projeto_cenas, projeto_linha (OCE-66), estilos, bibliotecas (Sons)',
    regra: 'Controles, trilhas, blocos, metadados e integridade são portados para o Dashboard; qualquer prévia de cena HTML/GSAP ou vídeo roda isolada (MP4 480p ou iframe sandbox), sem GSAP no bundle do Dashboard.',
  },
  {
    estrategia: 'Montar isolado',
    telas: 'novo_animado (História de palito, three.js r170)',
    regra: 'Experimental fora do caminho crítico da 1.0; se ativado futuramente, montar atrás de fronteira isolada para separar o código proprietário autorizado e three.js do shell principal.',
  },
  {
    estrategia: 'Substituída por módulo TARS',
    telas: 'casco, inicio, conversa, projeto_roteiro (leitura), projeto_entrega (revisão), oraculo, guia',
    regra: 'Reaproveitar Shell/Navegacao, Document Reader (LeitorRoteiroMorph), Review Center, Channel Manager, Chat TARS e docs/morph/ sem duplicar componentes.',
  },
  {
    estrategia: 'Excluída / Bloqueada',
    telas: 'vozes_biblioteca (OmniVoice/VitrinePro), mapa_extras (vitrine), fila_navegador, geracao_ia (extensão), cidade, marlene, Suporte/Repos',
    regra: 'Excluídas por decisão (D-03, D-05, D-07, D-08) ou bloqueadas por licença/extensão; nenhuma trava paga é contornada.',
  },
];

// Contrato do QA técnico e criativo (OCE-73). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasQa = { base: '/api/morph/qa' } as const;

export type EstadoTecnico = 'aprovado' | 'reprovado' | 'nao_medido';
export type EstadoCriativo = 'aprovado' | 'reprovado' | 'pendente' | 'nao_executado';
export type VereditoQa = 'liberado' | 'bloqueado' | 'pendente';

/** Dimensões do QA criativo (spec OCE-43, complemento B). Cada uma é uma skill própria com rubrica. */
export interface SkillQaCriativo { id: string; nome: string; rubrica: string }

export const skillsQaCriativo: readonly SkillQaCriativo[] = [
  { id: 'narrativa', nome: 'Qualidade narrativa', rubrica: 'A história tem abertura, progressão e fechamento claros e entrega a promessa do título.' },
  { id: 'roteiro_natural', nome: 'Naturalidade do roteiro', rubrica: 'O texto soa falado, sem frases de manual, repetições mecânicas ou jargão sem explicação.' },
  { id: 'direcao_arte', nome: 'Direção de arte', rubrica: 'As cenas seguem a direção de arte do canal, com hierarquia visual e sem composição genérica.' },
  { id: 'coerencia_dna', nome: 'Coerência com o Channel DNA', rubrica: 'Tom, marca, regras de cena e regras de QA do DNA vigente são respeitados; nada proibido aparece.' },
  { id: 'legibilidade', nome: 'Legibilidade', rubrica: 'Textos e legendas são legíveis na resolução de entrega e não são cobertos por outros elementos.' },
  { id: 'composicao', nome: 'Composição', rubrica: 'Enquadramento, foco e uso do espaço sustentam a fala de cada cena.' },
  { id: 'motion', nome: 'Motion', rubrica: 'Movimento e transições são suaves, motivados e consistentes com o estilo do canal.' },
  { id: 'ritmo', nome: 'Ritmo', rubrica: 'A duração das cenas e o corte acompanham a fala e mantêm a atenção sem pressa nem arrasto.' },
  { id: 'voz_natural', nome: 'Naturalidade da voz', rubrica: 'A locução é natural, sem cortes audíveis, pronúncia estranha ou entonação robótica.' },
  { id: 'sincronizacao', nome: 'Sincronização', rubrica: 'Imagem, legenda e fala estão alinhadas; cada cena cobre o trecho falado.' },
  { id: 'sound_design', nome: 'Sound design', rubrica: 'Música, efeitos e mix servem à voz, sem competir com ela nem estourar.' },
  { id: 'montagem', nome: 'Qualidade percebida da montagem', rubrica: 'O conjunto parece acabado: sem barras, rostos indevidos, repetições de material ou lacunas.' },
];

export interface CheckTecnico { id: string; ok: boolean; detalhe: string }

export interface ParteTecnica {
  estado: EstadoTecnico;
  /** De onde vêm as medidas: o job da Render Farm que validou o arquivo (ffprobe e volumedetect). Nunca do cliente. */
  fonte: { tipo: 'render_job'; jobId: string } | null;
  arquivo: { nome: string; sha256: string; bytes: number; duracao_s: number; largura: number | null; altura: number | null; volume_medio_db: number | null } | null;
  checks: CheckTecnico[];
  problemas: string[];
}

export type EstadoDimensao = 'aprovado' | 'reprovado' | 'atencao';

export interface DimensaoCriativa {
  id: string;
  estado: EstadoDimensao;
  comentario: string;
  /** Protocolo de feedback: onde (cena e/ou timecode) e o que fazer. Obrigatório quando a dimensão não está aprovada. */
  local: string | null;
  acaoSugerida: string | null;
}

export interface ParteCriativa {
  estado: EstadoCriativo;
  /** Execução na Execution port (Orca) que produziu o parecer. */
  execucaoId: string | null;
  /** Modelo e esforço efetivos do preset da etapa `qa`. */
  modelo: { provedor: string; modelo: string; esforco: string; nivel: string; verificado: boolean } | null;
  skills: { id: string; nome: string }[];
  exemplos: { aprovados: ExemploQa[]; negados: ExemploQa[] };
  dna: { versao: number; hash: string | null; origem: string };
  dimensoes: DimensaoCriativa[];
  parecer: string | null;
  parecerEm: string | null;
  motivo: string | null;
}

/** `hash`: sha256 do conteúdo inteiro do arquivo do exemplo; editar o exemplo muda o hash mesmo com o mesmo `id`. */
export interface ExemploQa { id: string; tipo: string; titulo: string; resumo: string; fonte: string; hash: string }

export interface RelatorioQa {
  contract: 'morph-qa-relatorio';
  schema_version: 1;
  id: string;
  canal: string;
  video: string;
  /** Hash da entrada: mesmo arquivo, DNA, preset e exemplos geram o mesmo relatório (idempotência). */
  hash: string;
  contextoHash: string;
  /** Saída do passo anterior da esteira em que este relatório foi pedido; se mudar, o relatório deixa de valer. */
  entradaEsteira: string | null;
  criadoEm: string;
  tecnico: ParteTecnica;
  criativo: ParteCriativa;
  veredito: VereditoQa;
  /** O veredito só é `liberado` com as duas partes aprovadas; FFprobe sozinho nunca aprova. */
  motivos: string[];
}

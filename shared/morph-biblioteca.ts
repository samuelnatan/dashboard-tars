// Contrato da Creative Library do MORPH (OCE-63). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasBiblioteca = { base: '/api/morph/biblioteca' } as const;

export const contratoBiblioteca = 'morph-biblioteca' as const;
export const versaoSchemaBiblioteca = 1 as const;

/** `componente` guarda o que não é nenhuma das sete categorias do pedido (motores, skills), para a migração não perder linha. */
export const tiposBiblioteca = ['estilo', 'tipo_roteiro', 'personagem', 'asset', 'musica', 'efeito', 'template', 'componente'] as const;
export type TipoBiblioteca = typeof tiposBiblioteca[number];

/** importado: entrou no catálogo; funcional: passou nas conferências estruturais; incompativel: não serve a um formato exigido; falhou: não foi possível ler ou faltam arquivos. */
export const estadosBiblioteca = ['importado', 'funcional', 'incompativel', 'falhou'] as const;
export type EstadoBiblioteca = typeof estadosBiblioteca[number];

export const formatosBiblioteca = ['16:9', '9:16'] as const;
export type FormatoBiblioteca = typeof formatosBiblioteca[number];
export type Compatibilidade = 'sim' | 'nao' | 'desconhecida';

export type JsonValor = string | number | boolean | null | JsonValor[] | { [k: string]: JsonValor };

export interface AmostraBiblioteca { tipo: 'cena' | 'imagem' | 'video' | 'audio' | 'texto'; ref: string; descricao?: string }

export interface LicencaBiblioteca {
  /** Texto de licença como veio da fonte (ex.: `Apache-2.0`). */
  texto: string;
  categoria: 'permissiva' | 'propria' | 'desconhecida';
}

export interface ProvenienciaBiblioteca {
  /** De onde veio (repositório ou projeto de origem), como registrado na fonte. */
  origem: string;
  /** Qual fonte do MORPH ou do legado alimentou o item. */
  fonte: 'motor-morph/motion_pacotes' | 'legado' | 'studio-lab';
  /** Caminho relativo à raiz da fonte; nunca absoluto. */
  caminho: string;
}

/** Linha original do legado, guardada inteira para a ida e volta sem perda. */
export interface RegistroLegado { arquivo: string; ordem: number; campos: Record<string, string> }

export interface EntradaBiblioteca {
  contract: typeof contratoBiblioteca;
  schema_version: typeof versaoSchemaBiblioteca;
  /** Estável: `<tipo>:<identificador>`; não muda com renome nem com reimportação. */
  id: string;
  /** Ids antigos que ainda resolvem para este item (ex.: o id derivado do rótulo antes de o id passar a vir do destino do link). */
  aliases: string[];
  tipo: TipoBiblioteca;
  nome: string;
  familia: string;
  componentes: string[];
  /** Quem renderiza ou executa o item (ex.: `gsap`, `render`, `renderAt`, `remotion`); vazio quando não se aplica. */
  engine: string;
  parametros: Record<string, JsonValor>;
  compatibilidade: Record<FormatoBiblioteca, Compatibilidade>;
  versao: string;
  /** Formato do item em disco (ex.: `pacote-motion`, `csv`, `markdown`). */
  formato: string;
  amostras: AmostraBiblioteca[];
  proveniencia: ProvenienciaBiblioteca;
  licenca: LicencaBiblioteca;
  estado: EstadoBiblioteca;
  motivoEstado: string | null;
  /** Nível da evidência do estado: `estrutural` não significa que houve render. */
  evidencia: 'nenhuma' | 'estrutural' | 'render';
  /** `indisponivel` para o que é exclusivo da versão paga ou está travado; o MORPH nunca destrava. */
  disponibilidade: 'disponivel' | 'indisponivel';
  motivoIndisponibilidade: string | null;
  legado: RegistroLegado | null;
}

export interface ContagemBiblioteca {
  total: number;
  porEstado: Record<EstadoBiblioteca, number>;
  porTipo: Record<TipoBiblioteca, number>;
  indisponiveis: number;
}

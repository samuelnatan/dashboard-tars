import type {
  CapacidadesMotor, EntradaProjetoMotor, EstiloMotor, EtapaMotor, ProjetoMotor, SaudeMotor,
} from '../../../shared/morph.js';

/** Engine port: tudo que o Dashboard pede ao Motor MORPH. O adaptador real fala HTTP em loopback; o fake vive em memória. */
export interface PortaMotor {
  saude(): Promise<SaudeMotor>;
  capacidades(): Promise<CapacidadesMotor>;
  listarEstilos(): Promise<EstiloMotor[]>;
  criarProjeto(entrada: EntradaProjetoMotor): Promise<ProjetoMotor>;
  abrirProjeto(id: string): Promise<ProjetoMotor | null>;
  /** Roda o projeto até a etapa pedida (retoma de onde parou). `desde` refaz a partir dessa etapa (o Motor recebe `forcar`); `refazer` sem `desde` refaz só a etapa final. */
  rodarEtapa(id: string, ate: EtapaMotor, opcoes?: { refazer?: boolean; desde?: EtapaMotor }): Promise<void>;
  /** Importa uma locução gravada como narração do projeto (sem gerar voz, sem custo). */
  importarLocucao(id: string, nome: string, bytes: Buffer): Promise<void>;
  estado(id: string): Promise<ProjetoMotor | null>;
  cancelar(id: string): Promise<boolean>;
  /** Operações do editor nativo do motor; nunca expõe a porta HTTP local ao navegador. */
  lerLinha(id: string): Promise<unknown>;
  capacidadesRegeneracaoLinha(id: string): Promise<{ cenas: number[]; blocosProntos: number[]; desdeBloco: string[] }>;
  operarLinha(id: string, operacao: string, args: Record<string, unknown>): Promise<unknown>;
  historicoLinha(id: string, acao: 'desfazer' | 'refazer'): Promise<unknown>;
  regenerarCenaLinha(id: string, cena: number): Promise<unknown>;
  regenerarBlocoLinha(id: string, bloco: number, desde: string): Promise<unknown>;
  /**
   * Prévia animada do estilo de motion, renderizada pelo motor local (sem IA e sem custo). Devolve o caminho da prévia no
   * servidor do motor (`/previa/<arquivo>.mp4`), pronto para `baixarPrevia`.
   */
  previaDoEstilo(estilo: string): Promise<{ caminho: string }>;
  /** Baixa a prévia (caminho devolvido por `previaDoEstilo`) para um arquivo novo; recusa sobrescrever. */
  baixarPrevia(caminho: string, destino: string): Promise<void>;
}

export class MotorIndisponivel extends Error {
  constructor(mensagem = 'O Motor MORPH não está ligado.') { super(mensagem); }
}
export class MotorRecusou extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

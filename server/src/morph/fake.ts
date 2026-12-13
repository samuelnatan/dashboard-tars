import { etapasMotor, type CapacidadesMotor, type EntradaProjetoMotor, type EstiloMotor, type EtapaMotor, type ProjetoMotor, type SaudeMotor } from '../../../shared/morph.js';
import { MotorRecusou, type PortaMotor } from './porta.js';

/** Engine fake para os testes: em memória, determinística, sem processo nem rede. */
export class MotorFalso implements PortaMotor {
  readonly chamadas: string[] = [];
  private projetos = new Map<string, ProjetoMotor>();
  private proximo = 1;
  constructor(private readonly estilos: EstiloMotor[] = [{ id: 'documentario', nome: 'Documentário' }]) {}

  async saude(): Promise<SaudeMotor> {
    return { estado: 'ligado', reinicios: 0, porta: null, pid: null, desde: null };
  }
  async capacidades(): Promise<CapacidadesMotor> {
    return { versao: 'fake', etapas: etapasMotor, estilos: this.estilos, formatos: ['16:9'], omnivoice: false };
  }
  async listarEstilos() { return this.estilos; }
  /** Conteúdo da prévia fake: bytes fixos por estilo (o executor mede com a função injetada nos testes). */
  async previaDoEstilo(estilo: string): Promise<{ caminho: string }> {
    this.chamadas.push(`previa:${estilo}`);
    if (!this.estilos.some(e => e.id === estilo)) throw new MotorRecusou(404, 'Estilo não existe.');
    const h = Buffer.from(estilo).toString('hex').padEnd(16, '0').slice(0, 16);
    return { caminho: `/previa/pacote-${h}.mp4` };
  }
  async baixarPrevia(caminho: string, destino: string): Promise<void> {
    this.chamadas.push(`baixar:${caminho}`);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(destino, `PREVIA-FAKE ${caminho}`, { flag: 'wx' });
  }
  async criarProjeto(entrada: EntradaProjetoMotor): Promise<ProjetoMotor> {
    this.chamadas.push('criar');
    if (!entrada.titulo.trim()) throw new MotorRecusou(400, 'Título obrigatório.');
    const id = `projeto-${String(this.proximo++).padStart(3, '0')}`;
    const projeto: ProjetoMotor = {
      id, titulo: entrada.titulo, formato: '16:9', estado: 'novo', etapa_atual: null,
      etapas: etapasMotor.map(nome => ({ nome, status: 'pendente' })),
    };
    this.projetos.set(id, projeto);
    return structuredClone(projeto);
  }
  async abrirProjeto(id: string) { return this.estado(id); }
  async rodarEtapa(id: string, ate: EtapaMotor, opcoes?: { refazer?: boolean; desde?: EtapaMotor }) {
    this.chamadas.push(`etapa:${ate}`);
    const p = this.projetos.get(id);
    if (!p) throw new MotorRecusou(404, 'Projeto inexistente.');
    for (const etapa of p.etapas) {
      if (opcoes?.refazer || etapa.status !== 'ok') etapa.status = 'ok';
      if (etapa.nome === ate) break;
    }
    p.estado = p.etapas.every(e => e.status === 'ok') ? 'pronto' : 'parado';
  }
  readonly locucoes: { id: string; nome: string; bytes: number }[] = [];
  async importarLocucao(id: string, nome: string, bytes: Buffer) {
    this.chamadas.push('locucao');
    if (!this.projetos.has(id)) throw new MotorRecusou(404, 'Projeto inexistente.');
    this.locucoes.push({ id, nome, bytes: bytes.length });
  }
  async estado(id: string) {
    const p = this.projetos.get(id);
    return p ? structuredClone(p) : null;
  }
  async cancelar(id: string) {
    this.chamadas.push('cancelar');
    const p = this.projetos.get(id);
    if (!p) return false;
    const estavaRodando = p.estado === 'rodando';
    if (estavaRodando) p.estado = 'parado';
    return estavaRodando;
  }
}

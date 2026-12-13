import { etapasMotor, type CapacidadesMotor, type EntradaProjetoMotor, type EstiloMotor, type EtapaMotor, type ProjetoMotor, type SaudeMotor } from '../../../shared/morph.js';
import { MotorRecusou, type PortaMotor } from './porta.js';

/** Engine fake para os testes: em memória, determinística, sem processo nem rede. */
export class MotorFalso implements PortaMotor {
  readonly chamadas: string[] = [];
  private projetos = new Map<string, ProjetoMotor>();
  private linhas = new Map<string, { documento: any; desfazer: any[]; refazer: any[] }>();
  private readonly capacidadesLinha = { cenas: [0, 1], blocosProntos: [1, 2], desdeBloco: ['voz', 'so_voz', 'tempos', 'direcao', 'midia', 'legenda', 'render_cenas', 'montagem'] };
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
    this.linhas.set(id, { documento: {
      formato: 1, qps: 30, versao: 1, editado: true, editavel: true, acervo: {
        cena_a: { tipo: 'video', caminho: 'cena-a.mp4', quadros: 120 }, cena_b: { tipo: 'video', caminho: 'cena-b.mp4', quadros: 120 },
        voz: { tipo: 'audio', caminho: 'voz.wav', quadros: 240 },
      }, sequencias: [{ id: 's1', nome: 'Principal', trilhas: [
        { id: 't_v1', tipo: 'video', nome: 'Cenas', trancada: false }, { id: 't_a1', tipo: 'audio', nome: 'Voz', trancada: false },
      ], clipes: [
        { id: 'c_cena000', trilha: 't_v1', inicio: 0, dur: 90, nome: 'Cena A', tipo: 'video', midia: 'cena_a', entrada: 0, volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 0, bloco: 1 }, estado: 'pronto' },
        { id: 'c_cena001', trilha: 't_v1', inicio: 90, dur: 90, nome: 'Cena B', tipo: 'video', midia: 'cena_b', entrada: 0, volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { cena: 1, bloco: 2 }, estado: 'pronto' },
        { id: 'c_voz1', trilha: 't_a1', inicio: 0, dur: 180, nome: 'Voz · bloco 1', tipo: 'audio', midia: 'voz', entrada: 0, volume: 1, velocidade: 1, fade_in: 0, fade_out: 0, origem: { bloco: 1 }, estado: 'pronto' },
      ] }], aberta: 's1', gerado_de: 'synthetic-fixture',
    }, desfazer: [], refazer: [] });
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

  private linha(id: string) {
    const linha = this.linhas.get(id);
    if (!linha) throw new MotorRecusou(404, 'Projeto ou documento de timeline inexistente.');
    return linha;
  }

  private estadoLinha(id: string) {
    const linha = this.linha(id), doc = structuredClone(linha.documento), seq = doc.sequencias.find((s: any) => s.id === doc.aberta) ?? doc.sequencias[0];
    return { documento: doc, avisos: [], apelidos: {}, duracao: Math.max(0, ...seq.clipes.map((c: any) => c.inicio + c.dur)),
      pode_desfazer: linha.desfazer.length > 0, pode_refazer: linha.refazer.length > 0, proposta: null, versoes: [], buracos: [] };
  }

  async lerLinha(id: string): Promise<unknown> {
    this.chamadas.push('linha:ler');
    return this.estadoLinha(id);
  }

  async capacidadesRegeneracaoLinha(id: string) {
    this.linha(id); this.chamadas.push('linha:capacidades');
    return structuredClone(this.capacidadesLinha);
  }

  async operarLinha(id: string, operacao: string, args: Record<string, unknown>): Promise<unknown> {
    this.chamadas.push(`linha:${operacao}`);
    const linha = this.linha(id), antes = structuredClone(linha.documento), doc = linha.documento;
    const seq = doc.sequencias.find((s: any) => s.id === doc.aberta) ?? doc.sequencias[0];
    const clip = (clipId: unknown) => {
      const c = seq.clipes.find((v: any) => v.id === clipId);
      if (!c) throw new MotorRecusou(400, 'Clipe não encontrado.');
      if (seq.trilhas.find((t: any) => t.id === c.trilha)?.trancada) throw new MotorRecusou(409, 'A trilha está trancada.');
      return c;
    };
    if (operacao === 'mover') {
      const c = clip(args.clipes ?? args.clipe), novo = Math.max(0, Number(args.inicio ?? (c.inicio + Number(args.delta ?? 0))));
      const ocupado = seq.clipes.find((o: any) => o !== c && o.trilha === c.trilha && novo < o.inicio + o.dur && o.inicio < novo + c.dur);
      c.inicio = ocupado ? ocupado.inicio + ocupado.dur : novo;
    } else if (operacao === 'aparar') {
      const c = clip(args.clipe), quadro = Number(args.quadro);
      if (args.lado === 'dir') c.dur = Math.max(1, quadro - c.inicio);
      else if (args.lado === 'esq') { const fim = c.inicio + c.dur; c.inicio = Math.max(0, Math.min(fim - 1, quadro)); c.dur = fim - c.inicio; }
      else throw new MotorRecusou(400, 'Lado de corte inválido.');
    } else if (operacao === 'dividir') {
      const c = clip(args.clipe), quadro = Number(args.quadro);
      if (quadro <= c.inicio || quadro >= c.inicio + c.dur) throw new MotorRecusou(400, 'O corte precisa ficar dentro do clipe.');
      const novo = structuredClone(c); novo.id = `${c.id}_corte`; novo.inicio = quadro; novo.dur = c.inicio + c.dur - quadro; c.dur = quadro - c.inicio;
      seq.clipes.push(novo);
    } else if (operacao === 'editar') {
      const c = clip(args.clipe);
      for (const chave of ['nome', 'volume', 'velocidade', 'fade_in', 'fade_out', 'midia', 'entrada']) if (chave in args) c[chave] = args[chave];
    } else if (operacao === 'trilha') {
      const tr = seq.trilhas.find((t: any) => t.id === args.trilha);
      if (!tr) throw new MotorRecusou(400, 'Trilha não encontrada.');
      if (args.acao === 'trancada') tr.trancada = args.valor === undefined ? !tr.trancada : Boolean(args.valor);
      else if (args.acao === 'renomear') tr.nome = String(args.nome ?? tr.nome);
    } else throw new MotorRecusou(400, 'Operação indisponível no motor fake.');
    linha.desfazer.push(antes); linha.refazer = []; doc.versao += 1; doc.editado = true;
    return { ok: true, versao: doc.versao };
  }

  async historicoLinha(id: string, acao: 'desfazer' | 'refazer'): Promise<unknown> {
    this.chamadas.push(`linha:${acao}`);
    const linha = this.linha(id), de = acao === 'desfazer' ? linha.desfazer : linha.refazer, para = acao === 'desfazer' ? linha.refazer : linha.desfazer;
    const alvo = de.pop();
    if (!alvo) throw new MotorRecusou(409, 'Nada para desfazer ou refazer.');
    para.push(structuredClone(linha.documento)); linha.documento = alvo; linha.documento.versao += 1;
    return { ok: true, versao: linha.documento.versao };
  }

  async regenerarCenaLinha(id: string, cena: number): Promise<unknown> {
    this.linha(id);
    if (!this.capacidadesLinha.cenas.includes(cena)) throw new MotorRecusou(409, 'Cena sintética sem mídia regenerável.');
    this.chamadas.push(`linha:regenerar-cena:${cena}`);
    return { ok: true, gravando: false, fixture: true };
  }

  async regenerarBlocoLinha(id: string, bloco: number, desde: string): Promise<unknown> {
    this.linha(id);
    if (!this.capacidadesLinha.desdeBloco.includes(desde)) throw new MotorRecusou(400, 'Etapa inválida na fixture sintética.');
    if (!this.capacidadesLinha.blocosProntos.includes(bloco)) throw new MotorRecusou(409, 'Bloco sintético não está pronto.');
    this.chamadas.push(`linha:regenerar-bloco:${bloco}`);
    return { ok: true, retomou: false, fixture: true };
  }
}

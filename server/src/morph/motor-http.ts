import { etapasMotor, type CapacidadesMotor, type EntradaProjetoMotor, type EstiloMotor, type EtapaMotor, type EstadoProjetoMotor, type ProjetoMotor, type SaudeMotor } from '../../../shared/morph.js';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MotorIndisponivel, MotorRecusou, type PortaMotor } from './porta.js';
import { CABECALHO_CHAVE } from './supervisor.js';

export interface FonteConexao {
  porta(): number | null;
  token(): string;
  saude(): SaudeMotor;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
type Json = Record<string, unknown>;

/** Adaptador real da Engine port: fala com o Motor MORPH por HTTP em 127.0.0.1, sempre com o token local. */
export class MotorHttp implements PortaMotor {
  constructor(private readonly conexao: FonteConexao, private readonly versao: string | null = null) {}

  private async chamar<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: Json, bruto?: { bytes: Buffer; cabecalhos: Record<string, string> }): Promise<T> {
    const porta = this.conexao.porta();
    if (porta === null) throw new MotorIndisponivel();
    let resposta: Response;
    try {
      resposta = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
        method: metodo, signal: AbortSignal.timeout(bruto ? 120_000 : 30_000),
        headers: { [CABECALHO_CHAVE]: this.conexao.token(), ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(bruto?.cabecalhos ?? {}) },
        body: bruto ? new Uint8Array(bruto.bytes) : corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new MotorIndisponivel();
    }
    const texto = await resposta.text();
    let dados: unknown = null;
    try { dados = texto ? JSON.parse(texto) : null; } catch { /* corpo que não é JSON */ }
    if (!resposta.ok) {
      const erro = dados && typeof dados === 'object' && typeof (dados as Json).erro === 'string' ? String((dados as Json).erro) : 'O Motor MORPH recusou o pedido.';
      throw new MotorRecusou(resposta.status, erro.slice(0, 300));
    }
    return dados as T;
  }

  private id(valor: string): string {
    if (!ID.test(valor)) throw new MotorRecusou(400, 'Identificador de projeto inválido.');
    return encodeURIComponent(valor);
  }

  async saude() { return this.conexao.saude(); }

  /** O motor grava a prévia do estilo (GPU local) e devolve `/previa/<hash>.mp4`; a renderização pode levar minutos. */
  async previaDoEstilo(estilo: string): Promise<{ caminho: string }> {
    if (!ID.test(estilo)) throw new MotorRecusou(400, 'Identificador de estilo inválido.');
    const porta = this.conexao.porta();
    if (porta === null) throw new MotorIndisponivel();
    let r: Response;
    try {
      r = await fetch(`http://127.0.0.1:${porta}/api/motion/previa`, {
        method: 'POST', signal: AbortSignal.timeout(15 * 60_000),
        headers: { [CABECALHO_CHAVE]: this.conexao.token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ estilo }),
      });
    } catch { throw new MotorIndisponivel(); }
    const dados = await r.json().catch(() => null) as { url?: string | null; erro?: string } | null;
    if (!r.ok) throw new MotorRecusou(r.status, String(dados?.erro ?? 'O Motor MORPH recusou a prévia.').slice(0, 300));
    if (!dados?.url || !/^\/previa\/(?:leg_|pacote-)?[0-9a-f]{16}\.mp4$/.test(dados.url)) throw new MotorRecusou(502, 'O motor não devolveu uma prévia válida.');
    return { caminho: dados.url };
  }

  async baixarPrevia(caminho: string, destino: string): Promise<void> {
    if (!/^\/previa\/(?:leg_|pacote-)?[0-9a-f]{16}\.mp4$/.test(caminho)) throw new MotorRecusou(400, 'Caminho de prévia inválido.');
    const porta = this.conexao.porta();
    if (porta === null) throw new MotorIndisponivel();
    let r: Response;
    try {
      r = await fetch(`http://127.0.0.1:${porta}${caminho}`, { signal: AbortSignal.timeout(5 * 60_000), headers: { [CABECALHO_CHAVE]: this.conexao.token() } });
    } catch { throw new MotorIndisponivel(); }
    if (!r.ok || !r.body) throw new MotorRecusou(r.status, 'O motor não entregou a prévia.');
    await pipeline(Readable.fromWeb(r.body as never), createWriteStream(destino, { flags: 'wx' })); // wx: nunca sobrescreve
  }

  /** Catálogo de estilos de motion. Não usa /api/estado: essa rota lê as vozes e quebra sem OmniVoice (resíduo da OCE-59). */
  async listarEstilos(): Promise<EstiloMotor[]> {
    const itens = await this.chamar<{ id: string; nome?: string }[]>('GET', '/api/motion/estilos');
    return (Array.isArray(itens) ? itens : []).map(e => ({ id: String(e.id), nome: String(e.nome ?? e.id) }));
  }

  async capacidades(): Promise<CapacidadesMotor> {
    return {
      versao: this.versao,
      etapas: etapasMotor,
      estilos: await this.listarEstilos(),
      formatos: ['16:9'], // 9:16 e cortes são travas da versão paga (decisão D-07/OCE-70)
      omnivoice: false,
    };
  }

  async criarProjeto(entrada: EntradaProjetoMotor): Promise<ProjetoMotor> {
    if (!entrada.titulo.trim()) throw new MotorRecusou(400, 'Título obrigatório.');
    const { nome } = await this.chamar<{ nome: string }>('POST', '/api/projetos', {
      titulo: entrada.titulo, formato: '16:9', iniciar: false, modo: entrada.texto ? 'roteiro' : 'titulo',
      ...(entrada.texto ? { texto: entrada.texto } : {}), ...(entrada.estilo ? { estilo: entrada.estilo } : {}),
    });
    const projeto = await this.estado(nome);
    if (!projeto) throw new MotorRecusou(502, 'O Motor MORPH criou o projeto, mas ele não apareceu.');
    return projeto;
  }

  abrirProjeto(id: string) { return this.estado(id); }

  /** Locução gravada vira a narração do projeto (o motor só decodifica e normaliza; nenhuma voz é gerada). */
  async importarLocucao(id: string, nome: string, bytes: Buffer): Promise<void> {
    await this.chamar('POST', `/api/projetos/${this.id(id)}/importar-audio`, undefined,
      { bytes, cabecalhos: { 'X-Nome': encodeURIComponent(nome), 'Content-Type': 'application/octet-stream' } });
  }

  async rodarEtapa(id: string, ate: EtapaMotor, opcoes?: { refazer?: boolean; desde?: EtapaMotor }): Promise<void> {
    await this.chamar('POST', `/api/projetos/${this.id(id)}/etapa`, {
      ate, ...(opcoes?.refazer || opcoes?.desde ? { refazer: true } : {}), ...(opcoes?.desde ? { forcar: opcoes.desde } : {}),
    });
  }

  async estado(id: string): Promise<ProjetoMotor | null> {
    let d: Json;
    try {
      d = await this.chamar<Json>('GET', `/api/projetos/${this.id(id)}`);
    } catch (erro) {
      if (erro instanceof MotorRecusou && erro.status === 404) return null;
      throw erro;
    }
    const etapas = (Array.isArray(d.etapas) ? d.etapas : []).map((e: Json) => ({
      nome: String(e.nome), status: String(e.status ?? 'pendente'),
      ...(typeof e.segundos === 'number' ? { segundos: e.segundos } : {}),
      ...(typeof e.erro === 'string' && e.erro ? { erro: e.erro.slice(0, 300) } : {}),
    }));
    const bruto = String(d.estado ?? 'parado');
    const estado: EstadoProjetoMotor = bruto === 'parado' && etapas.every(e => e.status === 'pendente') ? 'novo' :
      (['rodando', 'parado', 'pronto', 'falhou'].includes(bruto) ? bruto as EstadoProjetoMotor : 'parado');
    const entrada = (d.entrada ?? {}) as Json;
    return {
      id, titulo: String(d.titulo ?? id), formato: entrada.formato === '9:16' ? '9:16' : '16:9', estado,
      etapa_atual: typeof d.etapa_atual === 'string' ? d.etapa_atual : null, etapas,
      ...(typeof d.erro === 'string' && d.erro ? { erro: d.erro.slice(0, 300) } : {}),
    };
  }

  async cancelar(id: string): Promise<boolean> {
    const { ok } = await this.chamar<{ ok: boolean }>('POST', `/api/projetos/${this.id(id)}/cancelar`, {});
    return ok === true;
  }

  async lerLinha(id: string): Promise<unknown> {
    return this.chamar('GET', `/api/linha/${this.id(id)}`);
  }

  async capacidadesRegeneracaoLinha(id: string): Promise<{ cenas: number[]; blocosProntos: number[]; desdeBloco: string[] }> {
    const projeto = this.id(id);
    const [midias, blocos] = await Promise.all([
      this.chamar<{ cenas?: Record<string, { pode_regerar?: boolean }> }>('GET', `/api/linha/${projeto}/miniaturas`),
      this.chamar<{ blocos?: { estado?: string }[] }>('GET', `/api/blocos/${projeto}`),
    ]);
    const desdeBloco = ['voz', 'so_voz', 'tempos', 'direcao', 'midia', 'legenda', 'render_cenas', 'montagem'];
    return {
      cenas: Object.entries(midias.cenas ?? {}).filter(([, cena]) => cena.pode_regerar === true).map(([n]) => Number(n)).filter(Number.isSafeInteger),
      blocosProntos: (blocos.blocos ?? []).flatMap((bloco, i) => bloco.estado === 'pronto' ? [i + 1] : []),
      desdeBloco,
    };
  }

  async operarLinha(id: string, operacao: string, args: Record<string, unknown>): Promise<unknown> {
    return this.chamar('POST', `/api/linha/${this.id(id)}/op`, { op: operacao, args, origem: 'mao' });
  }

  async historicoLinha(id: string, acao: 'desfazer' | 'refazer'): Promise<unknown> {
    return this.chamar('POST', `/api/linha/${this.id(id)}/${acao}`, {});
  }

  async regenerarCenaLinha(id: string, cena: number): Promise<unknown> {
    const liberadas = await this.capacidadesRegeneracaoLinha(id);
    if (!liberadas.cenas.includes(cena)) throw new MotorRecusou(409, 'A cena não tem mídia regenerável pelo contrato do motor (mídia de motion/externa não pode ser regenerada por esta rota).');
    return this.chamar('POST', `/api/linha/${this.id(id)}/peca`, { acao: 'regerar_midia', cena, regravar: true });
  }

  async regenerarBlocoLinha(id: string, bloco: number, desde: string): Promise<unknown> {
    if (!Number.isSafeInteger(bloco) || bloco < 1) throw new MotorRecusou(400, 'Bloco inválido.');
    const capacidades = await this.capacidadesRegeneracaoLinha(id);
    if (!capacidades.desdeBloco.includes(desde)) throw new MotorRecusou(400, `Etapa inválida. Valores aceitos pelo motor: ${capacidades.desdeBloco.join(', ')}.`);
    if (!capacidades.blocosProntos.includes(bloco)) throw new MotorRecusou(409, `O motor só permite reprovar/refazer o bloco ${bloco} enquanto ele está pronto na produção ao vivo; estado não disponível para refação neste ponto.`);
    return this.chamar('POST', `/api/blocos/${this.id(id)}/${bloco}/reprovar`, { desde });
  }
}

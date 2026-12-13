import type { ProvedorVozId, VozConta } from '../../../../shared/morph.js';

/** Autorização de gasto registrada por Samuel. Sem ela, nenhum provedor pago sintetiza (listar vozes é leitura e não gasta). */
export interface AutorizacaoGasto { provedor: ProvedorVozId; por: string; motivo: string; ate: string; chamadas: number }

export interface Amostra { formato: 'wav' | 'mp3'; bytes: Buffer; provedor: ProvedorVozId; voz: string; simulada: boolean }

export class GastoNaoAutorizado extends Error {
  readonly codigo = 'gasto_pendente';
  constructor(readonly provedor: string) {
    super(`Gerar áudio em ${provedor} pode gastar crédito: falta a autorização do Samuel registrada. Nada foi enviado ao provedor.`);
  }
}
export class ProvedorIndisponivel extends Error {
  readonly codigo = 'provedor_indisponivel';
  constructor(mensagem: string, readonly status?: number) { super(mensagem); }
}

export interface ProvedorVoz {
  readonly id: ProvedorVozId;
  readonly nome: string;
  readonly custo: 'nenhum' | 'pago';
  configurado(): boolean;
  /** Somente leitura: não gasta crédito. */
  listarVozes(opcoes?: { idioma?: string; busca?: string }): Promise<VozConta[]>;
  /** Gera áudio. Provedor pago exige autorização válida. A voz é sempre a pedida: nunca troca, nunca clona. */
  sintetizar(voz: string, texto: string, autorizacao: AutorizacaoGasto | null): Promise<Amostra>;
}

type Busca = typeof fetch;
const LIMITE_TEXTO = 5000;

function exigirAutorizacao(provedor: ProvedorVozId, a: AutorizacaoGasto | null, agora = new Date()): AutorizacaoGasto {
  if (!a || a.provedor !== provedor || !a.por.trim() || !a.motivo.trim() || a.chamadas < 1 || !(new Date(a.ate) > agora)) {
    throw new GastoNaoAutorizado(provedor);
  }
  return a;
}

async function pedir(busca: Busca, url: string, init: RequestInit, nome: string): Promise<Response> {
  let r: Response;
  try { r = await busca(url, { ...init, signal: AbortSignal.timeout(20_000) }); }
  catch { throw new ProvedorIndisponivel(`${nome} não respondeu.`); }
  if (r.status === 401 || r.status === 403) throw new ProvedorIndisponivel(`${nome} recusou a chave configurada.`, r.status);
  if (r.status === 402 || r.status === 429) throw new ProvedorIndisponivel(`${nome} sem crédito ou cota: pendência para o Samuel.`, r.status);
  if (!r.ok) throw new ProvedorIndisponivel(`${nome} respondeu ${r.status}.`, r.status);
  return r;
}

export interface OpcoesFish { chave: () => string | undefined; base?: string; modelo?: () => string | undefined; busca?: Busca }

/** Fish Audio: lista as vozes da biblioteca/conta e fala com um reference_id JÁ existente. Não envia amostra: não clona. */
export class FishAudio implements ProvedorVoz {
  readonly id = 'fish' as const;
  readonly nome = 'Fish Audio';
  readonly custo = 'pago' as const;
  constructor(private readonly o: OpcoesFish) {}
  configurado() { return Boolean(this.o.chave()?.trim()); }
  private cabecalho(): Record<string, string> {
    const chave = this.o.chave()?.trim();
    if (!chave) throw new ProvedorIndisponivel('Fish Audio sem chave configurada.');
    return { Authorization: `Bearer ${chave}` };
  }
  async listarVozes(opcoes: { idioma?: string; busca?: string } = {}): Promise<VozConta[]> {
    const url = new URL('/model', this.o.base ?? 'https://api.fish.audio');
    url.searchParams.set('page_size', '50');
    if (opcoes.busca) url.searchParams.set('title', opcoes.busca);
    if (opcoes.idioma) url.searchParams.set('language', opcoes.idioma);
    const r = await pedir(this.o.busca ?? fetch, url.toString(), { headers: this.cabecalho() }, this.nome);
    const corpo = await r.json() as { items?: { _id?: string; title?: string; languages?: string[] }[] };
    return (corpo.items ?? []).filter(i => i._id).map(i => ({ id: i._id!, nome: i.title ?? i._id!, ...(i.languages?.[0] ? { idioma: i.languages[0] } : {}) }));
  }
  async sintetizar(voz: string, texto: string, autorizacao: AutorizacaoGasto | null): Promise<Amostra> {
    exigirAutorizacao(this.id, autorizacao);
    if (!voz.trim() || texto.length > LIMITE_TEXTO) throw new ProvedorIndisponivel('Voz ou texto inválido para a Fish Audio.');
    const r = await pedir(this.o.busca ?? fetch, new URL('/v1/tts', this.o.base ?? 'https://api.fish.audio').toString(), {
      method: 'POST', headers: { ...this.cabecalho(), 'Content-Type': 'application/json', model: this.o.modelo?.() ?? 's3-pro-free' },
      body: JSON.stringify({ text: texto, reference_id: voz, format: 'mp3' }),
    }, this.nome);
    return { formato: 'mp3', bytes: Buffer.from(await r.arrayBuffer()), provedor: this.id, voz, simulada: false };
  }
}

export interface OpcoesGoogle { chave: () => string | undefined; base?: string; busca?: Busca }

/** Google Cloud Text-to-Speech: lista as vozes (leitura) e sintetiza com uma voz da lista. */
export class GoogleTts implements ProvedorVoz {
  readonly id = 'google' as const;
  readonly nome = 'Google Text-to-Speech';
  readonly custo = 'pago' as const;
  constructor(private readonly o: OpcoesGoogle) {}
  configurado() { return Boolean(this.o.chave()?.trim()); }
  private cabecalho(): Record<string, string> {
    const chave = this.o.chave()?.trim();
    if (!chave) throw new ProvedorIndisponivel('Google Text-to-Speech sem chave configurada.');
    return { 'x-goog-api-key': chave };
  }
  async listarVozes(opcoes: { idioma?: string } = {}): Promise<VozConta[]> {
    const url = new URL('/v1/voices', this.o.base ?? 'https://texttospeech.googleapis.com');
    if (opcoes.idioma) url.searchParams.set('languageCode', opcoes.idioma);
    const r = await pedir(this.o.busca ?? fetch, url.toString(), { headers: this.cabecalho() }, this.nome);
    const corpo = await r.json() as { voices?: { name?: string; languageCodes?: string[] }[] };
    return (corpo.voices ?? []).filter(v => v.name).map(v => ({ id: v.name!, nome: v.name!, ...(v.languageCodes?.[0] ? { idioma: v.languageCodes[0] } : {}) }));
  }
  async sintetizar(voz: string, texto: string, autorizacao: AutorizacaoGasto | null): Promise<Amostra> {
    exigirAutorizacao(this.id, autorizacao);
    const idioma = /^[a-z]{2,3}-[A-Za-z]{2,4}/.exec(voz)?.[0];
    if (!idioma || texto.length > LIMITE_TEXTO) throw new ProvedorIndisponivel('Voz ou texto inválido para o Google Text-to-Speech.');
    const r = await pedir(this.o.busca ?? fetch, new URL('/v1/text:synthesize', this.o.base ?? 'https://texttospeech.googleapis.com').toString(), {
      method: 'POST', headers: { ...this.cabecalho(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: { text: texto }, voice: { languageCode: idioma, name: voz }, audioConfig: { audioEncoding: 'MP3' } }),
    }, this.nome);
    const corpo = await r.json() as { audioContent?: string };
    if (!corpo.audioContent) throw new ProvedorIndisponivel('O Google Text-to-Speech não devolveu áudio.');
    return { formato: 'mp3', bytes: Buffer.from(corpo.audioContent, 'base64'), provedor: this.id, voz, simulada: false };
  }
}

/** WAV de teste determinístico (tom curto proporcional ao texto): sem rede, sem custo. */
export function wavDeTeste(texto: string, voz: string): Buffer {
  const taxa = 8000;
  const amostras = Math.min(taxa * 10, Math.max(taxa / 4, texto.length * 80));
  const dados = Buffer.alloc(amostras * 2);
  const f = 200 + (Array.from(voz).reduce((a, c) => a + c.charCodeAt(0), 0) % 400);
  for (let i = 0; i < amostras; i++) dados.writeInt16LE(Math.round(Math.sin(2 * Math.PI * f * i / taxa) * 8000), i * 2);
  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0); cab.writeUInt32LE(36 + dados.length, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16);
  cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22); cab.writeUInt32LE(taxa, 24); cab.writeUInt32LE(taxa * 2, 28);
  cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(dados.length, 40);
  return Buffer.concat([cab, dados]);
}

/** Provedor de teste: grátis, determinístico, conta as chamadas. */
export class ProvedorFalso implements ProvedorVoz {
  readonly id = 'fake' as const;
  readonly nome = 'Provedor de teste';
  readonly custo = 'nenhum' as const;
  readonly chamadas: string[] = [];
  falharNaVoz: string | null = null;
  constructor(private readonly vozes: VozConta[] = [{ id: 'voz-a', nome: 'Voz A', idioma: 'pt-BR' }, { id: 'voz-b', nome: 'Voz B', idioma: 'pt-BR' }]) {}
  configurado() { return true; }
  async listarVozes() { this.chamadas.push('listar'); return this.vozes; }
  async sintetizar(voz: string, texto: string): Promise<Amostra> {
    this.chamadas.push(`sintetizar:${voz}`);
    if (!this.vozes.some(v => v.id === voz)) throw new ProvedorIndisponivel('Voz inexistente no provedor.');
    if (this.falharNaVoz === voz) throw new ProvedorIndisponivel('Falha simulada do provedor.');
    return { formato: 'wav', bytes: wavDeTeste(texto, voz), provedor: this.id, voz, simulada: true };
  }
}

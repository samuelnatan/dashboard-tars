import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { AjustesVoz, AjustesVozVersao, ProvedorVozId, VozOficial } from '../../../../shared/morph.js';
import { transacao } from '../../banco.js';

export class VozOficialAusente extends Error {
  readonly codigo = 'voz_oficial_ausente';
  constructor(canal: string) { super(`O canal ${canal} não tem voz oficial registrada. Nada é narrado com outra voz no lugar.`); }
}
export class ClonagemNaoAutorizada extends Error {
  readonly codigo = 'clonagem_nao_autorizada';
  constructor(canal: string) { super(`Clonar voz no canal ${canal} exige autorização registrada do Samuel.`); }
}
export class AjusteInvalido extends Error {}

const CANAL = /^[A-Za-z0-9][\w.-]{0,63}$/;
const PROVEDORES: readonly ProvedorVozId[] = ['fish', 'google', 'importada', 'fake'];
const AJUSTES_PADRAO: AjustesVoz = { velocidade: 1, pausas: 'padrao', idioma: 'pt-BR' };

export function validarAjustes(entrada: unknown): AjustesVoz {
  if (!entrada || typeof entrada !== 'object') throw new AjusteInvalido('Ajustes inválidos.');
  const e = entrada as Record<string, unknown>;
  const valores = { ...AJUSTES_PADRAO, ...e } as Record<string, unknown>;
  const extras = Object.keys(e).filter(k => !(k in AJUSTES_PADRAO));
  if (extras.length) throw new AjusteInvalido(`Ajuste desconhecido: ${extras[0]}.`);
  if (typeof valores.velocidade !== 'number' || !(valores.velocidade >= 0.7 && valores.velocidade <= 1.3)) throw new AjusteInvalido('Velocidade deve ficar entre 0,7 e 1,3.');
  if (!['curtas', 'padrao', 'longas'].includes(valores.pausas as string)) throw new AjusteInvalido('Pausas: curtas, padrao ou longas.');
  if (typeof valores.idioma !== 'string' || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(valores.idioma)) throw new AjusteInvalido('Idioma inválido.');
  return valores as unknown as AjustesVoz;
}

/** Voz oficial e ajustes por canal. Tudo que muda grava uma versão nova; nada é sobrescrito e nada muda sozinho. */
export class VozDosCanais {
  constructor(private readonly db: DatabaseSync, private readonly raizBrain: string | null = null) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_voz_oficial (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, provedor TEXT NOT NULL, voz TEXT NOT NULL,
        nome TEXT, por TEXT NOT NULL, motivo TEXT NOT NULL, em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_voz_ajustes (canal TEXT NOT NULL, versao INTEGER NOT NULL, valores TEXT NOT NULL, nota TEXT, em TEXT NOT NULL, PRIMARY KEY (canal, versao));
      CREATE TABLE IF NOT EXISTS morph_voz_clonagem (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, por TEXT NOT NULL, motivo TEXT NOT NULL, em TEXT NOT NULL, revogada INTEGER NOT NULL DEFAULT 0);
    `);
  }

  private canal(canal: string): string {
    if (!CANAL.test(canal)) throw new AjusteInvalido('Canal inválido.');
    return canal;
  }

  /** Voz oficial: a registrada aqui por decisão explícita; senão a do TARS-BRAIN (somente leitura). */
  oficial(canal: string): VozOficial | null {
    this.canal(canal);
    const l = this.db.prepare('SELECT provedor, voz, nome FROM morph_voz_oficial WHERE canal = ? ORDER BY id DESC LIMIT 1').get(canal) as { provedor: ProvedorVozId; voz: string; nome: string | null } | undefined;
    if (l) return { provedor: l.provedor, id: l.voz, ...(l.nome ? { nome: l.nome } : {}), origem: 'registrada' };
    return this.doBrain(canal);
  }

  private doBrain(canal: string): VozOficial | null {
    if (!this.raizBrain) return null;
    try {
      const cfg = JSON.parse(readFileSync(join(this.raizBrain, '02-projetos', 'CANAIS', canal, 'TARS_VOICE_CONFIG.json'), 'utf8')) as { reference_id?: unknown; reference_title?: unknown };
      if (typeof cfg.reference_id !== 'string' || !/^[0-9a-f]{32}$/i.test(cfg.reference_id)) return null;
      return { provedor: 'fish', id: cfg.reference_id, ...(typeof cfg.reference_title === 'string' ? { nome: cfg.reference_title } : {}), origem: 'brain' };
    } catch { return null; }
  }

  /** Trocar a voz oficial é decisão humana: exige quem decidiu e por quê. Nenhum fluxo automático chama isto. */
  definirOficial(canal: string, voz: { provedor: ProvedorVozId; id: string; nome?: string }, decisao: { por: string; motivo: string }): void {
    this.canal(canal);
    if (!PROVEDORES.includes(voz.provedor) || !voz.id.trim()) throw new AjusteInvalido('Voz inválida.');
    if (!decisao.por?.trim() || /^(auto|automatico|automático|sistema|bot|claude)$/i.test(decisao.por.trim()) || !decisao.motivo?.trim()) {
      throw new AjusteInvalido('Trocar a voz oficial exige o nome de quem decidiu e o motivo; não pode ser automático.');
    }
    this.db.prepare('INSERT INTO morph_voz_oficial (canal, provedor, voz, nome, por, motivo, em) VALUES (?,?,?,?,?,?,?)')
      .run(canal, voz.provedor, voz.id, voz.nome ?? null, decisao.por.trim(), decisao.motivo.trim(), new Date().toISOString());
  }

  /** A voz com que a produção narra: a oficial ou nada. Sem plano B silencioso. */
  vozParaProducao(canal: string): VozOficial {
    const v = this.oficial(canal);
    if (!v) throw new VozOficialAusente(canal);
    return v;
  }

  ajustes(canal: string): AjustesVozVersao | null {
    const l = this.db.prepare('SELECT versao, valores, nota, em FROM morph_voz_ajustes WHERE canal = ? ORDER BY versao DESC LIMIT 1').get(this.canal(canal)) as { versao: number; valores: string; nota: string | null; em: string } | undefined;
    return l ? { versao: l.versao, valores: JSON.parse(l.valores) as AjustesVoz, criadoEm: l.em, nota: l.nota } : null;
  }

  historicoAjustes(canal: string): AjustesVozVersao[] {
    return (this.db.prepare('SELECT versao, valores, nota, em FROM morph_voz_ajustes WHERE canal = ? ORDER BY versao DESC').all(this.canal(canal)) as { versao: number; valores: string; nota: string | null; em: string }[])
      .map(l => ({ versao: l.versao, valores: JSON.parse(l.valores) as AjustesVoz, criadoEm: l.em, nota: l.nota }));
  }

  salvarAjustes(canal: string, entrada: unknown, nota?: string): AjustesVozVersao {
    const valores = validarAjustes(entrada);
    return transacao(this.db, () => {
      const atual = (this.db.prepare('SELECT MAX(versao) AS v FROM morph_voz_ajustes WHERE canal = ?').get(this.canal(canal)) as { v: number | null }).v ?? 0;
      const em = new Date().toISOString();
      this.db.prepare('INSERT INTO morph_voz_ajustes (canal, versao, valores, nota, em) VALUES (?,?,?,?,?)').run(canal, atual + 1, JSON.stringify(valores), nota ?? null, em);
      return { versao: atual + 1, valores, criadoEm: em, nota: nota ?? null };
    });
  }

  /** Autorização para clonar voz de um canal (registrada por quem decidiu). Hoje nenhum provedor clona: isto é a trava. */
  registrarClonagem(canal: string, decisao: { por: string; motivo: string }): void {
    if (!decisao.por?.trim() || !decisao.motivo?.trim()) throw new AjusteInvalido('A autorização de clonagem exige quem decidiu e o motivo.');
    this.db.prepare('INSERT INTO morph_voz_clonagem (canal, por, motivo, em) VALUES (?,?,?,?)').run(this.canal(canal), decisao.por.trim(), decisao.motivo.trim(), new Date().toISOString());
  }
  exigirClonagem(canal: string): void {
    const l = this.db.prepare('SELECT id FROM morph_voz_clonagem WHERE canal = ? AND revogada = 0 LIMIT 1').get(this.canal(canal));
    if (!l) throw new ClonagemNaoAutorizada(canal);
  }
}

/** Autorizações de gasto com provedor pago, registradas por quem decidiu. O servidor HTTP não cria nenhuma: sem registro, nada é gasto. */
export class AutorizacoesGasto {
  constructor(private readonly db: DatabaseSync) {
    db.exec('CREATE TABLE IF NOT EXISTS morph_voz_gasto (id INTEGER PRIMARY KEY AUTOINCREMENT, provedor TEXT NOT NULL, por TEXT NOT NULL, motivo TEXT NOT NULL, ate TEXT NOT NULL, chamadas INTEGER NOT NULL, usadas INTEGER NOT NULL DEFAULT 0)');
  }
  registrar(a: { provedor: ProvedorVozId; por: string; motivo: string; ate: string; chamadas: number }): void {
    if (!a.por.trim() || !a.motivo.trim() || a.chamadas < 1 || !(new Date(a.ate) > new Date())) throw new AjusteInvalido('Autorização de gasto incompleta.');
    this.db.prepare('INSERT INTO morph_voz_gasto (provedor, por, motivo, ate, chamadas) VALUES (?,?,?,?,?)').run(a.provedor, a.por.trim(), a.motivo.trim(), a.ate, a.chamadas);
  }
  /** Reserva uma chamada da autorização vigente mais antiga com saldo; null se não houver. */
  reservar(provedor: ProvedorVozId): { provedor: ProvedorVozId; por: string; motivo: string; ate: string; chamadas: number } | null {
    return transacao(this.db, () => {
      const l = this.db.prepare('SELECT id, por, motivo, ate, chamadas - usadas AS saldo FROM morph_voz_gasto WHERE provedor = ? AND ate > ? AND usadas < chamadas ORDER BY id LIMIT 1')
        .get(provedor, new Date().toISOString()) as { id: number; por: string; motivo: string; ate: string; saldo: number } | undefined;
      if (!l) return null;
      this.db.prepare('UPDATE morph_voz_gasto SET usadas = usadas + 1 WHERE id = ?').run(l.id);
      return { provedor, por: l.por, motivo: l.motivo, ate: l.ate, chamadas: l.saldo };
    });
  }
}

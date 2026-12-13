import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import {
  contratoBiblioteca, versaoSchemaBiblioteca, type AmostraBiblioteca, type EntradaBiblioteca, type JsonValor,
} from '../../../../shared/morph-biblioteca.js';
import { motivoDeExclusao } from './escopo.js';
import { classificarLicenca } from './licenca.js';

interface CenaPacote { nome?: unknown; arquivo?: unknown; modelos?: unknown; dur_s?: unknown; exemplo?: unknown; cobre?: unknown; quando?: unknown; campos?: unknown }
interface Pacote { id?: unknown; nome?: unknown; origem?: unknown; licenca?: unknown; tecnica?: unknown; relogio?: unknown; cena_previa?: unknown; edicao?: unknown; cenas?: unknown }

const texto = (v: unknown): string => typeof v === 'string' ? v : '';
const dentro = (base: string, rel: string): string | null => {
  const alvo = resolve(base, rel);
  return alvo === base || alvo.startsWith(base + sep) ? alvo : null;
};

/** Versão do motor importado, lida de `VERSAO.txt` (`... versão 1.0.2`); `desconhecida` quando não existe. */
export function versaoDoMotor(raizMotor: string): string {
  try { return /vers[ãa]o\s+([\w.-]+)/i.exec(readFileSync(join(raizMotor, 'VERSAO.txt'), 'utf8'))?.[1] ?? 'desconhecida'; } catch { return 'desconhecida'; }
}

/**
 * Cataloga os pacotes de motion do Motor MORPH (`motion_pacotes/<id>/pacote.json`). O conteúdo é dado: nada é executado.
 * O estado vem de conferências estruturais (arquivos, licença, id) e a evidência é marcada `estrutural`.
 */
export function catalogarPacotes(raizMotor: string): EntradaBiblioteca[] { return catalogarPacotesComExclusoes(raizMotor).entradas; }

/** Como `catalogarPacotes`, devolvendo também o que a exclusão explícita (OmniVoice, vitrine paga) deixou de fora. */
export function catalogarPacotesComExclusoes(raizMotor: string): { entradas: EntradaBiblioteca[]; excluidos: { pasta: string; motivo: string }[] } {
  const pasta = join(raizMotor, 'motion_pacotes');
  const excluidos: { pasta: string; motivo: string }[] = [];
  if (!existsSync(pasta)) return { entradas: [], excluidos };
  const versaoMotor = versaoDoMotor(raizMotor);
  const saida: EntradaBiblioteca[] = [];
  for (const dirNome of readdirSync(pasta).sort()) {
    const dir = join(pasta, dirNome);
    if (dirNome.startsWith('_') || !statSync(dir).isDirectory()) continue;
    const caminho = `motion_pacotes/${dirNome}/pacote.json`;
    const fora = motivoDeExclusao(dirNome);
    if (fora) { excluidos.push({ pasta: dirNome, motivo: fora }); continue; }
    const base: EntradaBiblioteca = {
      contract: contratoBiblioteca, schema_version: versaoSchemaBiblioteca, id: `estilo:${dirNome}`, aliases: [], tipo: 'estilo', nome: dirNome,
      familia: dirNome.split('.')[0]!, componentes: [], engine: '', parametros: {}, compatibilidade: { '16:9': 'desconhecida', '9:16': 'desconhecida' },
      versao: versaoMotor, formato: 'pacote-motion', amostras: [], proveniencia: { origem: 'desconhecida', fonte: 'motor-morph/motion_pacotes', caminho },
      licenca: { texto: 'não informada', categoria: 'desconhecida' }, estado: 'importado', motivoEstado: null, evidencia: 'nenhuma',
      disponibilidade: 'disponivel', motivoIndisponibilidade: null, legado: null,
    };
    let p: Pacote;
    try { p = JSON.parse(readFileSync(join(dir, 'pacote.json'), 'utf8')) as Pacote; } catch {
      saida.push({ ...base, estado: 'falhou', motivoEstado: 'pacote.json ausente ou ilegível', evidencia: 'estrutural' }); continue;
    }
    const foraPeloConteudo = motivoDeExclusao(texto(p.id), texto(p.nome), texto(p.origem));
    if (foraPeloConteudo) { excluidos.push({ pasta: dirNome, motivo: foraPeloConteudo }); continue; }
    const cenas = (Array.isArray(p.cenas) ? p.cenas : []) as CenaPacote[];
    const edicao = (p.edicao && typeof p.edicao === 'object' ? p.edicao : {}) as Record<string, JsonValor>;
    const problemas: string[] = [];
    if (texto(p.id) !== dirNome) problemas.push(`id do pacote (${texto(p.id) || 'vazio'}) difere da pasta`);
    if (!cenas.length) problemas.push('pacote sem cenas');
    const amostras: AmostraBiblioteca[] = [];
    const componentes: string[] = [];
    for (const c of cenas) {
      const rel = texto(c.arquivo);
      const alvo = rel ? dentro(dir, rel) : null;
      if (!alvo || !existsSync(alvo)) problemas.push(`cena ${texto(c.nome) || '?'} sem arquivo`);
      componentes.push(`cena:${texto(c.nome)}`);
      amostras.push({ tipo: 'cena', ref: `motion_pacotes/${dirNome}/${rel}`, descricao: c.exemplo ? JSON.stringify(c.exemplo) : undefined });
    }
    if (texto(p.cena_previa) && !cenas.some(c => c.nome === p.cena_previa)) problemas.push('cena_previa não existe nas cenas');
    for (const k of ['moldura', 'transicao']) {
      const ref = k === 'moldura' ? edicao.moldura : (edicao.transicao as Record<string, JsonValor> | undefined)?.html;
      if (typeof ref === 'string') { componentes.push(`edicao:${k}`); const alvo = dentro(dir, ref); if (!alvo || !existsSync(alvo)) problemas.push(`edição ${k} sem arquivo`); }
    }
    const licencaTexto = texto(p.licenca);
    const semLicenca = !licencaTexto.trim();
    let estado: EntradaBiblioteca['estado'] = 'funcional';
    let motivo: string | null = 'Conferência estrutural: pacote, cenas e arquivos de edição presentes. Sem render nesta conferência.';
    if (problemas.length) { estado = 'falhou'; motivo = problemas.join('; '); }
    else if (semLicenca) { estado = 'incompativel'; motivo = 'Sem licença registrada: não entra em uso até a proveniência estar completa.'; }
    saida.push({
      ...base, nome: texto(p.nome) || dirNome, componentes, engine: texto(p.relogio),
      parametros: { tecnica: texto(p.tecnica), cena_previa: texto(p.cena_previa), edicao, cenas: cenas.map(c => ({ nome: texto(c.nome), modelos: Array.isArray(c.modelos) ? c.modelos.map(String) : [], dur_s: typeof c.dur_s === 'number' ? c.dur_s : null })) } as Record<string, JsonValor>,
      // O validador do motor grava cada cena em 16:9 e 9:16 (motor_morph/nucleo/motion/pacotes.py); a compatibilidade é a declarada por ele.
      compatibilidade: { '16:9': 'sim', '9:16': 'sim' },
      amostras, proveniencia: { origem: texto(p.origem) || 'desconhecida', fonte: 'motor-morph/motion_pacotes', caminho },
      licenca: classificarLicenca(licencaTexto), estado, motivoEstado: motivo, evidencia: 'estrutural',
    });
  }
  return { entradas: saida, excluidos };
}

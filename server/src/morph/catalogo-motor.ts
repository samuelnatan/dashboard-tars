import { copyFileSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Dados oficiais do catálogo de motion no root efetivo do executor (OCE-64).
 *
 * O Motor MORPH resolve `motion_pacotes/` a partir de `MOTOR_MORPH_DADOS` (o root de dados), não da pasta do programa. Um root de dados
 * sem esses arquivos faz todo job de amostra falhar no motor. Este módulo confere o que o job exige e, quando a pasta do programa tem o
 * conteúdo oficial, copia só o que falta: nunca sobrescreve, nunca segue link simbólico, nunca toca em `_previas` nem em saídas de render.
 */

export const ESTILO_VALIDO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** Pastas compartilhadas que o motor HTML referencia (`_comum/camera.js`, vendor) e que toda amostra precisa. */
const PASTAS_COMUNS = ['_comum', '_vendor'] as const;

export interface ResultadoCatalogo { ok: boolean; problemas: string[]; copiados: number; divergentes: string[] }

function listarArquivos(pasta: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(pasta, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isSymbolicLink()) continue; // nunca segue link: o que não é arquivo regular da fonte não é copiado
    if (e.isDirectory()) out.push(...listarArquivos(pasta, r));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

/** Copia só arquivos ausentes (`COPYFILE_EXCL`). Arquivo presente com tamanho diferente é divergência: fica como está e é relatado. */
function copiarAusentes(fonte: string, destino: string, rels: string[], r: ResultadoCatalogo): void {
  for (const rel of rels) {
    const de = join(fonte, rel), para = join(destino, rel);
    if (existsSync(para)) {
      if (lstatSync(para).isFile() && lstatSync(de).size !== lstatSync(para).size) r.divergentes.push(rel);
      continue;
    }
    mkdirSync(dirname(para), { recursive: true });
    copyFileSync(de, para, constants.COPYFILE_EXCL);
    r.copiados++;
  }
}

/** O que o motor lê no root de dados para renderizar os estilos pedidos. Lista vazia = pronto. */
export function conferirCatalogoMotor(dados: string, estilos: readonly string[]): string[] {
  const pacotes = join(dados, 'motion_pacotes');
  if (!existsSync(pacotes)) return [`${pacotes} não existe: o root de dados do motor não tem os pacotes de motion.`];
  const p: string[] = [];
  if (!existsSync(join(pacotes, '_comum'))) p.push('motion_pacotes/_comum ausente.');
  const catalogo = join(pacotes, 'catalogo.json');
  if (existsSync(catalogo)) {
    try {
      const j = JSON.parse(readFileSync(catalogo, 'utf8')) as { estilos?: unknown };
      if (!Array.isArray(j.estilos)) p.push('motion_pacotes/catalogo.json sem a lista "estilos".');
    } catch { p.push('motion_pacotes/catalogo.json não é JSON válido.'); }
  }
  for (const id of estilos) {
    if (!ESTILO_VALIDO.test(id)) { p.push(`id de estilo inválido: ${id.slice(0, 40)}.`); continue; }
    if (!existsSync(join(pacotes, id, 'pacote.json')) && !existsSync(join(pacotes, id, 'estilo.json'))) p.push(`motion_pacotes/${id}/pacote.json ausente.`);
  }
  return p;
}

/**
 * Sincronização idempotente da fonte oficial (`<programa>/motion_pacotes`) para o root de dados e conferência final.
 * Sem fonte, ou com fonte e dados na mesma pasta, só confere.
 */
export function garantirCatalogoMotor(programa: string | null, dados: string, estilos: readonly string[]): ResultadoCatalogo {
  const r: ResultadoCatalogo = { ok: false, problemas: [], copiados: 0, divergentes: [] };
  const fonte = programa ? join(programa, 'motion_pacotes') : null;
  const destino = join(dados, 'motion_pacotes');
  const mesma = !!fonte && join(programa!, 'motion_pacotes').toLowerCase() === destino.toLowerCase();
  if (fonte && !mesma && existsSync(fonte)) {
    try {
      const rels: string[] = [];
      for (const c of PASTAS_COMUNS) if (existsSync(join(fonte, c))) rels.push(...listarArquivos(fonte, c));
      if (existsSync(join(fonte, 'catalogo.json'))) rels.push('catalogo.json');
      for (const id of estilos) if (ESTILO_VALIDO.test(id) && existsSync(join(fonte, id))) rels.push(...listarArquivos(fonte, id));
      copiarAusentes(fonte, destino, rels, r);
    } catch (e) { r.problemas.push(`Falha ao sincronizar os pacotes oficiais: ${(e as Error).message}`.slice(0, 300)); }
  }
  r.problemas.push(...conferirCatalogoMotor(dados, estilos));
  r.ok = r.problemas.length === 0;
  return r;
}

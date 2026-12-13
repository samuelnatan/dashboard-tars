import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, constants, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, parse, resolve, sep } from 'node:path';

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

function verificarSemLinks(caminho: string): void {
  const absoluto = resolve(caminho), raiz = parse(absoluto).root;
  let atual = raiz;
  for (const parte of absoluto.slice(raiz.length).split(/[\\/]+/).filter(Boolean)) {
    atual = join(atual, parte);
    try {
      const st = lstatSync(atual);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`componente não é diretório seguro: ${atual}`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
  }
}

function criarDiretoriosSeguros(caminho: string): void {
  const absoluto = resolve(caminho), raiz = parse(absoluto).root;
  let atual = raiz;
  for (const parte of absoluto.slice(raiz.length).split(/[\\/]+/).filter(Boolean)) {
    atual = join(atual, parte);
    try {
      const st = lstatSync(atual);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`destino não é diretório seguro: ${atual}`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      mkdirSync(atual);
    }
  }
}

/** SHA-256 do conteúdo, lido em blocos (sem carregar o arquivo inteiro). */
function sha256Arquivo(caminho: string): string {
  const h = createHash('sha256'), buf = Buffer.allocUnsafe(1 << 20), fd = openSync(caminho, 'r');
  try { for (let n = readSync(fd, buf, 0, buf.length, null); n > 0; n = readSync(fd, buf, 0, buf.length, null)) h.update(buf.subarray(0, n)); }
  finally { closeSync(fd); }
  return h.digest('hex');
}

/**
 * Copia só arquivos ausentes (`COPYFILE_EXCL`). Arquivo presente é comparado por conteúdo (SHA-256; tamanho igual não basta, OCE-64):
 * se difere do oficial, fica como está (nunca sobrescreve) e vira problema, então o catálogo não fica `ok` e nenhum job é aceito.
 */
function copiarAusentes(fonte: string, destino: string, rels: string[], r: ResultadoCatalogo): void {
  for (const rel of rels) {
    const de = join(fonte, rel), para = join(destino, rel);
    try { verificarSemLinks(destino); verificarSemLinks(dirname(para)); }
    catch (e) { r.problemas.push(`Destino inseguro: ${(e as Error).message}`.slice(0, 240)); continue; }
    try {
      const st = lstatSync(para);
      if (st.isSymbolicLink() || !st.isFile()) { r.problemas.push(`Destino inseguro (link ou não arquivo): ${rel}.`); continue; }
      let detalhe: string | null = null; // null = conteúdo idêntico
      try {
        // tamanho diferente já prova divergência; tamanho igual exige conferir o conteúdo (não prova igualdade)
        if (lstatSync(de).size !== st.size) detalhe = 'tamanho diferente';
        else { const o = sha256Arquivo(de), d = sha256Arquivo(para); if (o !== d) detalhe = `sha256 oficial ${o.slice(0, 12)}… x destino ${d.slice(0, 12)}…`; }
      } catch (e) { r.problemas.push(`Falha ao conferir o conteúdo de ${rel}: ${(e as Error).message}`.slice(0, 240)); continue; }
      if (detalhe) {
        r.divergentes.push(rel);
        r.problemas.push(`Conteúdo divergente do oficial em ${rel} (${detalhe}; não sobrescrito): restaure o arquivo oficial antes de enfileirar.`);
      }
      continue;
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') { r.problemas.push(`Falha ao inspecionar destino ${rel}: ${(e as Error).message}`.slice(0, 240)); continue; } }
    try { verificarSemLinks(destino); criarDiretoriosSeguros(dirname(para)); }
    catch (e) { r.problemas.push(`Destino inseguro: ${(e as Error).message}`.slice(0, 240)); continue; }
    copyFileSync(de, para, constants.COPYFILE_EXCL);
    r.copiados++;
  }
}

/** O que o motor lê no root de dados para renderizar os estilos pedidos. Lista vazia = pronto. */
export function conferirCatalogoMotor(dados: string, estilos: readonly string[], raizOficialSegura?: string): string[] {
  const pacotes = join(dados, 'motion_pacotes');
  const p: string[] = [];
  let raizPacotes = pacotes;
  try {
    verificarSemLinks(dados);
    const st = lstatSync(pacotes);
    if (st.isSymbolicLink()) {
      if (!raizOficialSegura || realpathSync(pacotes).toLowerCase() !== realpathSync(raizOficialSegura).toLowerCase()) return ['Destino inseguro: motion_pacotes é link simbólico/junction não autorizado.'];
      raizPacotes = realpathSync(pacotes);
    } else verificarSemLinks(pacotes);
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return [`Destino inseguro: ${(e as Error).message}`]; }
  if (!existsSync(pacotes)) return [`${pacotes} não existe: o root de dados do motor não tem os pacotes de motion.`];
  try { verificarSemLinks(join(raizPacotes, '_comum')); } catch (e) { p.push(`Destino inseguro: ${(e as Error).message}`); }
  if (!existsSync(join(raizPacotes, '_comum'))) p.push('motion_pacotes/_comum ausente.');
  const catalogo = join(raizPacotes, 'catalogo.json');
  try { const st = lstatSync(catalogo); if (st.isSymbolicLink() || !st.isFile()) p.push('Destino inseguro: catalogo.json não é arquivo regular.'); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') p.push(`Destino inseguro: ${(e as Error).message}`); }
  if (existsSync(catalogo)) {
    try {
      const j = JSON.parse(readFileSync(catalogo, 'utf8')) as { estilos?: unknown };
      if (!Array.isArray(j.estilos)) p.push('motion_pacotes/catalogo.json sem a lista "estilos".');
    } catch { p.push('motion_pacotes/catalogo.json não é JSON válido.'); }
  }
  for (const id of estilos) {
    if (!ESTILO_VALIDO.test(id)) { p.push(`id de estilo inválido: ${id.slice(0, 40)}.`); continue; }
    const pastaEstilo = join(raizPacotes, id);
    try { verificarSemLinks(pastaEstilo); } catch (e) { p.push(`Destino inseguro: ${(e as Error).message}`); continue; }
    let achou = false;
    for (const nome of ['pacote.json', 'estilo.json']) {
      const arquivo = join(pastaEstilo, nome);
      try { const st = lstatSync(arquivo); if (st.isSymbolicLink() || !st.isFile()) p.push(`Destino inseguro: ${id}/${nome} não é arquivo regular.`); else achou = true; }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') p.push(`Destino inseguro: ${(e as Error).message}`); }
    }
    if (!achou) p.push(`motion_pacotes/${id}/pacote.json ausente.`);
  }
  return p;
}

/**
 * Fontes que o estilo declara em `assets/*.css` (`url(*.ttf|otf|woff|woff2)`) e que faltam no root de dados (OCE-64).
 *
 * Binários (fontes, GSAP) nunca entram no git: o importador os descarta e quem os provisiona é `scripts/morph-import/provisionar_binarios.py`
 * (origem fixada pelo importador, regras.py). Sem a fonte, o servidor local do motor responde 404 e cenas que fazem `await document.fonts.load(...)`
 * sem `catch` (ex.: `lemo.archive-lighttable/assets/mesa.js`) nunca chegam a `window.READY`: o motor só falha 30 s depois, com
 * `Waiting failed | Runtime.callFunctionOn timed out`. Esta conferência troca esse sintoma por uma causa nomeada, antes de abrir o navegador.
 * Não altera timeouts nem o comportamento do motor original; só lê.
 */
export function conferirFontesDoEstilo(dados: string, estilos: readonly string[]): string[] {
  const p: string[] = [];
  let raiz: string;
  try { raiz = realpathSync(join(dados, 'motion_pacotes')); } catch { return p; } // sem pacotes: conferirCatalogoMotor já relata
  for (const id of estilos) {
    if (!ESTILO_VALIDO.test(id)) continue;
    const assets = join(raiz, id, 'assets');
    let css: string[];
    try { css = readdirSync(assets).filter(n => n.toLowerCase().endsWith('.css')); } catch { continue; }
    for (const arq of css) {
      let txt: string;
      try { txt = readFileSync(join(assets, arq), 'utf8'); } catch { continue; }
      for (const m of txt.matchAll(/url\(\s*(['"]?)([^)'"?#]+\.(?:ttf|otf|woff2?))\1\s*\)/gi)) {
        const ref = m[2]!.trim();
        if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(ref)) continue; // só relativos ao estilo; nada de URL ou caminho absoluto
        const alvo = resolve(assets, ref);
        if (!alvo.startsWith(resolve(assets) + sep)) continue; // sai da pasta de assets: ignora
        const msg = `fonte ${id}/assets/${ref} ausente (binário fora do git; provisionar com scripts/morph-import/provisionar_binarios.py).`;
        if (!existsSync(alvo) && !p.includes(msg)) p.push(msg);
      }
    }
  }
  return p;
}

/**
 * Sincronização idempotente da fonte oficial (`<programa>/motion_pacotes`) para o root de dados e conferência final.
 * Sem fonte, ou com fonte e dados na mesma pasta, só confere.
 */
export function garantirCatalogoMotor(programa: string | null, dados: string, estilos: readonly string[]): ResultadoCatalogo {
  const r: ResultadoCatalogo = { ok: false, problemas: [], copiados: 0, divergentes: [] };
  const candidatas = programa ? [join(programa, 'motion_pacotes'), join(programa, 'motor-morph', 'motion_pacotes')] : [];
  const fonte = candidatas.find(c => { try { return lstatSync(c).isDirectory() && !lstatSync(c).isSymbolicLink(); } catch { return false; } }) ?? (programa ? candidatas[0]! : null);
  const destino = join(dados, 'motion_pacotes');
  let mesma = false;
  try { mesma = !!fonte && realpathSync(fonte).toLowerCase() === realpathSync(destino).toLowerCase(); } catch { /* destino ausente ou fonte inválida */ }
  if (fonte && !mesma && existsSync(fonte)) {
    try {
      verificarSemLinks(fonte);
      const rels: string[] = [];
      for (const c of PASTAS_COMUNS) if (existsSync(join(fonte, c))) rels.push(...listarArquivos(fonte, c));
      if (existsSync(join(fonte, 'catalogo.json'))) rels.push('catalogo.json');
      for (const id of estilos) if (ESTILO_VALIDO.test(id) && existsSync(join(fonte, id))) rels.push(...listarArquivos(fonte, id));
      copiarAusentes(fonte, destino, rels, r);
    } catch (e) { r.problemas.push(`Falha ao sincronizar os pacotes oficiais: ${(e as Error).message}`.slice(0, 300)); }
  }
  r.problemas.push(...conferirCatalogoMotor(dados, estilos, mesma && fonte ? fonte : undefined));
  r.ok = r.problemas.length === 0;
  return r;
}

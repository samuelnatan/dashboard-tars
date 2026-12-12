import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { estadosBiblioteca, tiposBiblioteca, type EntradaBiblioteca } from '../../shared/morph-biblioteca.js';
import { BibliotecaCriativa, BibliotecaErro } from '../src/morph/biblioteca/biblioteca.js';
import { ErroLegado, lerCsv, lerLegado, serializarCsv, serializarTabelaMd, lerTabelaMd } from '../src/morph/biblioteca/legado.js';
import { exportarLegado, gravarMigracao, migrarLegado, migrarTabelas } from '../src/morph/biblioteca/migrador.js';
import { catalogarPacotes } from '../src/morph/biblioteca/pacotes-motion.js';
import { esquemaBiblioteca, validarEntrada } from '../src/morph/biblioteca/schema.js';

const motor = resolve('engine', 'motor-morph');
const estudio = resolve('server', 'test', 'fixtures', 'biblioteca-estudio');
const temp = () => mkdtempSync(join(tmpdir(), 'painel-biblioteca-'));
const limpar = (t: import('node:test').TestContext, p: string) => t.after(() => rmSync(p, { recursive: true, force: true }));

function hashes(raiz: string): Record<string, string> {
  const r: Record<string, string> = {};
  const ir = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) ir(p); else r[p.slice(raiz.length)] = createHash('sha256').update(readFileSync(p)).digest('hex'); } };
  ir(raiz);
  return r;
}

test('schema: o catálogo dos pacotes de motion do motor valida e cada entrada tem id estável, licença e proveniência', () => {
  const lista = catalogarPacotes(motor);
  assert.equal(lista.length, 18, 'os 18 pacotes importados (sem _comum e _vendor)');
  for (const e of lista) assert.deepEqual(validarEntrada(e), [], e.id);
  assert.deepEqual(lista.map(e => e.id), lista.map(e => e.id).sort(), 'ordem e ids estáveis');
  assert.equal(new Set(lista.map(e => e.id)).size, lista.length);
  const b = lista.find(e => e.id === 'estilo:code2mp4.brutalist')!;
  assert.equal(b.engine, 'gsap');
  assert.equal(b.licenca.texto, 'Apache-2.0');
  assert.equal(b.licenca.categoria, 'permissiva');
  assert.deepEqual(b.compatibilidade, { '16:9': 'sim', '9:16': 'sim' });
  assert.equal(b.proveniencia.fonte, 'motor-morph/motion_pacotes');
  assert.ok(b.componentes.includes('cena:titulo') && b.componentes.includes('edicao:moldura'));
  assert.equal(b.versao, '1.0.2', 'versão do motor importado');
  assert.ok(lista.every(e => e.evidencia === 'estrutural'), 'nunca afirma render que não houve');
  const propria = lista.find(e => e.id === 'estilo:motor_morph.arquivo')!;
  assert.equal(propria.licenca.categoria, 'propria');
  assert.ok(!JSON.stringify(lista).match(/[A-Za-z]:[\\/]|\/Users\/|\/home\//), 'sem caminho absoluto');
  assert.equal((esquemaBiblioteca.properties.tipo.enum as readonly string[]).length, tiposBiblioteca.length);
});

test('schema rejeita entrada incompleta, id sem tipo, caminho absoluto e item indisponível funcional', () => {
  const base = catalogarPacotes(motor)[0]!;
  const ruim = (m: Partial<EntradaBiblioteca> | Record<string, unknown>) => validarEntrada({ ...base, ...m });
  assert.ok(validarEntrada(null).length);
  assert.ok(ruim({ id: 'sem-tipo' }).length);
  assert.ok(ruim({ id: 'asset:x' }).some(p => /não começa pelo tipo/.test(p)), 'id precisa seguir o tipo');
  assert.ok(ruim({ compatibilidade: { '16:9': 'sim' } }).length, 'exige os dois formatos');
  assert.ok(ruim({ estado: 'quase' }).length);
  assert.ok(ruim({ proveniencia: { ...base.proveniencia, caminho: 'C:\\dados\\x' } }).some(p => /absoluto/.test(p)));
  assert.ok(ruim({ amostras: [{ tipo: 'cena', ref: '/etc/passwd' }] }).some(p => /absoluto/.test(p)));
  assert.ok(ruim({ disponibilidade: 'indisponivel' }).some(p => /motivoIndisponibilidade/.test(p)));
  assert.ok(ruim({ disponibilidade: 'indisponivel', motivoIndisponibilidade: 'paga', estado: 'funcional' }).some(p => /não pode ser funcional/.test(p)));
});

test('estados aplicados aos pacotes: funcional na conferência estrutural, falhou com arquivo ausente, incompatível sem licença', t => {
  const raiz = temp(); limpar(t, raiz);
  cpSync(join(motor, 'motion_pacotes', 'code2mp4.brutalist'), join(raiz, 'motion_pacotes', 'code2mp4.brutalist'), { recursive: true });
  cpSync(join(motor, 'motion_pacotes', 'lemo.kino-montage'), join(raiz, 'motion_pacotes', 'lemo.kino-montage'), { recursive: true });
  cpSync(join(motor, 'motion_pacotes', 'mg15.12-aurora-glass'), join(raiz, 'motion_pacotes', 'mg15.12-aurora-glass'), { recursive: true });
  mkdirSync(join(raiz, 'motion_pacotes', 'quebrado.json'), { recursive: true });
  writeFileSync(join(raiz, 'motion_pacotes', 'quebrado.json', 'pacote.json'), '{ nao e json');
  mkdirSync(join(raiz, 'motion_pacotes', '_comum'), { recursive: true });
  // 1. arquivo de cena removido → falhou
  rmSync(join(raiz, 'motion_pacotes', 'lemo.kino-montage', 'cenas', 'titulo.html'), { force: true });
  const kino = JSON.parse(readFileSync(join(raiz, 'motion_pacotes', 'lemo.kino-montage', 'pacote.json'), 'utf8')) as { cenas: { arquivo: string }[] };
  rmSync(join(raiz, 'motion_pacotes', 'lemo.kino-montage', kino.cenas[0]!.arquivo), { force: true });
  // 2. sem licença → incompatível
  const aur = join(raiz, 'motion_pacotes', 'mg15.12-aurora-glass', 'pacote.json');
  const j = JSON.parse(readFileSync(aur, 'utf8')) as Record<string, unknown>; j.licenca = '';
  writeFileSync(aur, JSON.stringify(j));
  const por = Object.fromEntries(catalogarPacotes(raiz).map(e => [e.id, e]));
  assert.equal(por['estilo:code2mp4.brutalist']!.estado, 'funcional');
  assert.equal(por['estilo:lemo.kino-montage']!.estado, 'falhou');
  assert.match(por['estilo:lemo.kino-montage']!.motivoEstado ?? '', /sem arquivo/);
  assert.equal(por['estilo:mg15.12-aurora-glass']!.estado, 'incompativel');
  assert.match(por['estilo:mg15.12-aurora-glass']!.motivoEstado ?? '', /Sem licença/);
  assert.equal(por['estilo:quebrado.json']!.estado, 'falhou');
  assert.ok(!('estilo:_comum' in por), 'pastas de apoio não são estilos');
});

test('migração do legado: toda linha vira uma entrada válida, com tipo, estado e item travado indisponível', () => {
  const r = migrarLegado(estudio);
  assert.deepEqual(r.arquivosAusentes, []);
  assert.equal(r.arquivosLidos.length, 7);
  assert.equal(r.entradas.length, 3 + 5 + 2 + 4 + 2 + 2 + 2);
  for (const e of r.entradas) assert.deepEqual(validarEntrada(e), [], e.id);
  const tipos = new Set(r.entradas.map(e => e.tipo));
  for (const t of ['estilo', 'tipo_roteiro', 'personagem', 'asset', 'musica', 'efeito', 'template', 'componente'] as const) assert.ok(tipos.has(t), t);
  const por = Object.fromEntries(r.entradas.map(e => [e.id, e]));
  assert.equal(por['estilo:feltro-narrado']!.compatibilidade['9:16'], 'sim');
  assert.equal(por['estilo:colagem-papel']!.compatibilidade['16:9'], 'sim');
  assert.equal(por['componente:motor-remotion']!.tipo, 'componente', 'motor e skill não têm categoria própria: viram componente');
  assert.equal(por['template:template-anuncio']!.tipo, 'template');
});

test('migração aplica os estados da fonte e nunca destrava o que é pago', () => {
  const r = migrarLegado(estudio);
  const por = Object.fromEntries(r.entradas.map(e => [e.id, e]));
  assert.equal(por['componente:motor-remotion']!.estado, 'importado');
  assert.equal(por['componente:componente-sumido']!.estado, 'falhou');
  assert.match(por['componente:componente-sumido']!.motivoEstado ?? '', /caminho não existe/);
  assert.equal(por['componente:componente-ink']!.estado, 'funcional', 'validado na fonte, com evidência estrutural');
  assert.equal(por['musica:musica-suave-01']!.tipo, 'musica');
  assert.equal(por['efeito:sfx-pancada']!.tipo, 'efeito');
  const paga = por['estilo:vitrine-paga']!;
  assert.equal(paga.disponibilidade, 'indisponivel');
  assert.notEqual(paga.estado, 'funcional');
  assert.match(paga.motivoIndisponibilidade ?? '', /não destrava/);
  assert.equal(por['estilo:feltro-narrado']!.disponibilidade, 'disponivel');
  assert.equal(por['asset:fonte-serif']!.licenca.categoria, 'permissiva');
  assert.equal(por['asset:broll-horta']!.licenca.categoria, 'desconhecida');
});

test('migração sem perda: ida e volta devolve as tabelas originais, célula por célula', () => {
  const { arquivos } = lerLegado(estudio);
  const { entradas } = migrarTabelas(arquivos);
  const volta = exportarLegado(entradas);
  assert.equal(volta.length, arquivos.length);
  for (const original of arquivos) {
    const v = volta.find(x => x.arquivo === original.arquivo)!;
    assert.deepEqual(v.colunas, original.colunas, original.arquivo);
    assert.deepEqual(v.linhas, original.linhas, original.arquivo);
  }
  // pelo texto: serializar e ler de novo não muda nada, inclusive aspas, vírgulas e barra escapada
  for (const v of volta) {
    const texto = v.formato === 'csv' ? serializarCsv(v.colunas, v.linhas) : serializarTabelaMd(v.colunas, v.linhas);
    const relido = v.formato === 'csv' ? (() => { const t = lerCsv(texto); return { colunas: t[0]!, linhas: t.slice(1) }; })() : lerTabelaMd(texto);
    assert.deepEqual(relido.colunas, v.colunas);
    assert.deepEqual(relido.linhas, v.linhas, v.arquivo);
  }
  assert.ok(volta.some(v => v.linhas.some(l => l.some(c => c.includes('"v2"')))), 'aspas preservadas');
  assert.ok(volta.some(v => v.linhas.some(l => l.some(c => c.includes('\\|')))), 'barra escapada preservada');
});

test('migração para arquivo: recusa gravar dentro do legado, não altera a origem e é idempotente', t => {
  const raiz = temp(); limpar(t, raiz);
  const origem = join(raiz, 'estudio');
  cpSync(estudio, origem, { recursive: true });
  const antes = hashes(origem);
  assert.throws(() => gravarMigracao(origem, join(origem, 'saida.json')), ErroLegado);
  const saida = join(raiz, 'saida', 'biblioteca.json');
  const r1 = gravarMigracao(origem, saida);
  const um = readFileSync(saida, 'utf8');
  gravarMigracao(origem, saida);
  assert.equal(readFileSync(saida, 'utf8'), um, 'mesma entrada, mesma saída');
  assert.equal(r1.entradas.length, (JSON.parse(um) as { entradas: unknown[] }).entradas.length);
  assert.deepEqual(hashes(origem), antes, 'o legado não foi tocado');
  assert.ok(!existsSync(join(origem, 'saida')));
});

test('migração falha em vez de perder: linha com células a mais, colunas repetidas e id repetido desambiguado', t => {
  const raiz = temp(); limpar(t, raiz);
  mkdirSync(join(raiz, 'roteiros'), { recursive: true });
  writeFileSync(join(raiz, 'roteiros', 'tipos.csv'), 'id,nome\na,A,sobrou\n');
  assert.throws(() => lerLegado(raiz), /mais células que colunas/);
  writeFileSync(join(raiz, 'roteiros', 'tipos.csv'), 'id,id\na,A\n');
  assert.throws(() => lerLegado(raiz), /colunas repetidas/);
  writeFileSync(join(raiz, 'roteiros', 'tipos.csv'), 'id,nome\na,Um\na,Dois\n');
  const r = migrarLegado(raiz);
  assert.deepEqual(r.entradas.map(e => e.id), ['tipo_roteiro:a', 'tipo_roteiro:a~2']);
  assert.equal(r.avisos.length, 1);
  assert.deepEqual(r.arquivosLidos, ['roteiros/tipos.csv']);
  assert.equal(r.arquivosAusentes.length, 6);
});

test('Creative Library: lista, filtra por formato e estado, conta por estado e tipo e persiste o estado aplicado', t => {
  const db = new DatabaseSync(':memory:');
  const b = new BibliotecaCriativa(db, { raizMotor: motor, raizLegado: estudio }, () => '2026-12-12T00:00:00.000Z');
  const c = b.contagem();
  assert.equal(c.total, 18 + 20);
  assert.equal(Object.values(c.porEstado).reduce((a, n) => a + n, 0), c.total);
  assert.equal(Object.values(c.porTipo).reduce((a, n) => a + n, 0), c.total);
  assert.deepEqual(Object.keys(c.porEstado), [...estadosBiblioteca]);
  assert.equal(c.indisponiveis, 1);
  assert.equal(c.porEstado.funcional, 18 + 1, '18 pacotes na conferência estrutural + 1 componente validado');
  assert.equal(b.listar({ tipo: 'estilo', formato: '9:16' }).length, 18 + 1);
  assert.equal(b.listar({ disponibilidade: 'indisponivel' }).length, 1);
  assert.equal(b.listar({ familia: 'lemo' }).length, 3);

  const id = 'estilo:code2mp4.tech';
  assert.throws(() => b.aplicarEstado(id, 'funcional', '', 'samuel'), BibliotecaErro);
  assert.throws(() => b.aplicarEstado(id, 'bom', 'x', 'samuel'), /Estado deve ser/);
  assert.throws(() => b.aplicarEstado(id, 'falhou', 'render quebrou', ''), /quem aplicou/);
  const e = b.aplicarEstado(id, 'falhou', 'render de 9:16 cortou o texto', 'revisor');
  assert.equal(e.estado, 'falhou');
  assert.equal(b.contagem().porEstado.falhou, c.porEstado.falhou + 1);
  // reabrir (nova instância no mesmo banco) mantém o estado aplicado
  const b2 = new BibliotecaCriativa(db, { raizMotor: motor, raizLegado: estudio });
  assert.equal(b2.obter(id).estado, 'falhou');
  assert.equal(b2.obter(id).motivoEstado, 'render de 9:16 cortou o texto');
  assert.throws(() => b2.obter('estilo:nao-existe'), /não encontrado/);

  // item travado: nunca vira funcional, por API nem por registro antigo
  assert.throws(() => b.aplicarEstado('estilo:vitrine-paga', 'funcional', 'liberar', 'samuel'), /não pode ser funcional/);
  db.prepare('INSERT INTO morph_biblioteca_estado VALUES (?, ?, ?, ?, ?)').run('estilo:vitrine-paga', 'funcional', 'registro antigo', 'x', 'y');
  assert.notEqual(b.obter('estilo:vitrine-paga').estado, 'funcional');
  assert.equal(b.obter('estilo:vitrine-paga').disponibilidade, 'indisponivel');
});

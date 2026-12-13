import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { aliasesDaAjuda, antigravity, claude, codex, esforcosDaAjuda, type ProvedorConexao } from '../src/morph/conexoes-descoberta.js';

const ajudaClaude = `
  --effort <level>                      Effort level for the current session
                                        (low, medium, high, xhigh, max)
  --model <model>                       Model for the current session. Use an
                                        alias for the latest model (e.g.
                                        'fable', 'opus', or 'sonnet') or a
                                        model's full name.
  -n, --name <name>                     Set a display name for this session
`;

test('descoberta: parsers leem esforço, aliases, catálogo do Codex e lista do Antigravity sem constantes', async () => {
  assert.deepEqual(esforcosDaAjuda(ajudaClaude), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.deepEqual(aliasesDaAjuda(ajudaClaude), ['fable', 'opus', 'sonnet']);

  const chamadas: string[] = [];
  const catalogo = JSON.stringify({ models: [
    { slug: 'm-visivel', display_name: 'Visível', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] },
    { slug: 'm-oculto', display_name: 'Oculto', visibility: 'hide', supported_reasoning_levels: [{ effort: 'medium' }] },
  ] });
  const executar = async (cmd: string, args: string[]) => {
    chamadas.push(`${cmd} ${args.join(' ')}`);
    const k = `${cmd} ${args.join(' ')}`;
    if (k === 'claude --version') return { codigo: 0, saida: '9.9.9 (Claude Code)\n' };
    if (k === 'claude --help') return { codigo: 0, saida: ajudaClaude };
    if (k === 'claude auth status') return { codigo: 0, saida: '{"loggedIn": true}' };
    if (k === 'codex --version') return { codigo: 0, saida: 'codex-cli 1.2.3\n' };
    if (k === 'codex login status') return { codigo: 0, saida: 'Logged in using ChatGPT\n' };
    if (k === 'codex debug models') return { codigo: 0, saida: catalogo };
    if (k === 'agy --help') return { codigo: 0, saida: '  --effort  Reasoning effort (none|low|high)\n' };
    if (k === 'agy models') return { codigo: 0, saida: 'Fetching available models...\nmod-a\tModelo A\nmod-b\tModelo B\n' };
    return { codigo: 127, saida: '' };
  };
  const c = await claude.descobrir(executar);
  assert.equal(c.autenticado, true);
  assert.equal(c.versao, '9.9.9');
  assert.deepEqual(c.modelos.map(m => [m.id, m.origem]), [['fable', 'alias-ajuda'], ['opus', 'alias-ajuda'], ['sonnet', 'alias-ajuda']]);
  const x = await codex.descobrir(executar);
  assert.equal(x.autenticado, true);
  assert.deepEqual(x.modelos.map(m => [m.id, m.oculto, m.esforcos]), [['m-visivel', false, ['low', 'high']], ['m-oculto', true, ['medium']]]);
  const a = await antigravity.descobrir(executar);
  assert.deepEqual(a.modelos.map(m => m.id), ['mod-a', 'mod-b']);
  assert.deepEqual(a.esforcos, ['none', 'low', 'high']);
  // Somente leitura: nenhum comando de login, execução de prompt ou chamada de geração.
  assert.ok(chamadas.every(k => !/\blogin(?! status)\b|\bexec\b|\brun\b|--print|-p /.test(k)), chamadas.join(' | '));
  // CLI ausente: indisponível, sem erro.
  const ausente = await codex.descobrir(async () => ({ codigo: 127, saida: '' }));
  assert.equal(ausente.disponivel, false);
});

type Resp = { status: number; corpo: any };
const PORTA = 4436;

function fakeProvedor(id: string, modelos: { id: string; esforcos: string[] }[], estado: { disponivel: boolean; autenticado: boolean | null }): ProvedorConexao {
  return {
    id, nome: id.toUpperCase(), cobranca: 'assinatura',
    async descobrir() {
      return {
        ...estado, versao: '1.0', aviso: null, esforcos: [...new Set(modelos.flatMap(m => m.esforcos))],
        modelos: modelos.map(m => ({ id: m.id, nome: m.id, esforcos: m.esforcos, origem: 'catalogo' as const, oculto: false })),
      };
    },
  };
}

test('API de conexões e presets: status, precedência global < canal < etapa, alternativo autorizado, modelo efetivo e limite de uso', async t => {
  const dados = await mkdtemp(join(tmpdir(), 'painel-conexoes-'));
  const fishEnvironmentBefore = process.env.FISH_AUDIO_API_KEY;
  const voiceModeBefore = process.env.MORPH_VOZ;
  process.env.FISH_AUDIO_API_KEY = 'synthetic-legacy-fish-key';
  process.env.BRAIN_ROOT = dados;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = String(PORTA);
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'fake';
  process.env.MORPH_CONEXOES = 'fake';
  process.env.MORPH_VOZ = 'real';
  const { server, conexoes, portaExecucao } = await import('../src/main.js');
  const fake = portaExecucao as unknown as ExecucaoFalsa;
  conexoes.registrar(fakeProvedor('claude', [
    { id: 'haiku', esforcos: ['low', 'medium'] }, { id: 'sonnet', esforcos: ['low', 'medium', 'high'] },
    { id: 'opus', esforcos: ['medium', 'high', 'xhigh'] }, { id: 'fable', esforcos: ['high'] },
  ], { disponivel: true, autenticado: true }));
  conexoes.registrar(fakeProvedor('codex', [{ id: 'gpt-x', esforcos: ['low', 'high'] }], { disponivel: true, autenticado: false }));
  conexoes.registrar(fakeProvedor('agy', [], { disponivel: false, autenticado: null }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (fishEnvironmentBefore === undefined) delete process.env.FISH_AUDIO_API_KEY;
    else process.env.FISH_AUDIO_API_KEY = fishEnvironmentBefore;
    if (voiceModeBefore === undefined) delete process.env.MORPH_VOZ;
    else process.env.MORPH_VOZ = voiceModeBefore;
    await rm(dados, { recursive: true, force: true }).catch(() => undefined);
  });
  const porta = (server.address() as { port: number }).port;
  const host = `127.0.0.1:${PORTA}`;
  const pedir = (metodo: 'GET' | 'POST', path: string, corpo?: unknown, hostHeader = host, headersExtra: Record<string, string> = {}) => new Promise<Resp>((resolve, reject) => {
    const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
    const req = request({
      host: '127.0.0.1', port: porta, path, method: metodo,
      headers: { host: hostHeader, ...(dado ? { 'content-type': 'application/json', 'x-painel': '1', origin: `http://${host}`, 'content-length': Buffer.byteLength(dado) } : {}), ...headersExtra },
    }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    if (dado) req.write(dado);
    req.end();
  });
  const b = '/api/morph/conexoes';
  const salvar = (corpo: Record<string, unknown>) => pedir('POST', `${b}/presets`, { autor: 'samuel', ...corpo });

  assert.equal((await pedir('GET', b, undefined, 'example.test:4436')).status, 403, 'Host estranho é recusado');

  // Connections & Secrets: strict CSRF/origin rejection and API redaction.
  const securityBase = '/api/settings/connections';
  assert.equal(process.env.FISH_AUDIO_API_KEY, undefined, 'legacy secret is removed from child-process environment after capture');
  const fishStatus = async () => (await pedir('GET', '/api/morph/voz/provedores')).corpo.find((p: { id: string }) => p.id === 'fish');
  assert.equal((await fishStatus()).configurado, false, 'legacy key is unavailable without explicit module scope');
  assert.equal((await pedir('GET', securityBase)).corpo.providers[0].configured, false);
  assert.equal((await pedir('POST', `${securityBase}/providers/fish/settings`, { model: 's3-pro-free', scopes: ['morph-voice'] })).status, 200);
  assert.equal((await fishStatus()).configurado, true, 'legacy env key remains compatible when MORPH Voice is explicitly authorized');
  assert.equal((await pedir('GET', securityBase)).corpo.providers[0].configured, true);
  await pedir('POST', `${securityBase}/providers/fish/settings`, { model: 's3-pro-free', scopes: [] });
  assert.equal((await pedir('POST', `${securityBase}/providers/fish/secret`, { secret: 'synthetic-secret-for-test' }, host, { 'x-painel': '0' })).status, 403);
  assert.equal((await pedir('POST', `${securityBase}/providers/fish/secret`, { secret: 'synthetic-secret-for-test' }, host, { origin: 'http://attacker.test' })).status, 403);
  const stored = await pedir('POST', `${securityBase}/providers/fish/secret`, { secret: 'synthetic-secret-for-test' });
  assert.equal(stored.status, 200);
  assert.equal(JSON.stringify(stored.corpo).includes('synthetic-secret-for-test'), false);
  const listed = await pedir('GET', securityBase);
  assert.equal(JSON.stringify(listed.corpo).includes('synthetic-secret-for-test'), false);
  assert.equal((await pedir('POST', `${securityBase}/providers/fish/test`, {})).status, 409, 'test route refuses absent module scope without contacting Fish');
  assert.equal((await pedir('POST', `${securityBase}/providers/fish/remove`, {})).status, 200);

  // Status real por provedor: nada testado ainda; depois do teste, disponibilidade, login e modelos descobertos.
  const antes = (await pedir('GET', b)).corpo;
  assert.deepEqual(antes.provedores.map((p: { id: string; estado: string }) => [p.id, p.estado]), [['claude', 'nao_testado'], ['codex', 'nao_testado'], ['agy', 'nao_testado']]);
  assert.equal((await pedir('GET', `${b}/provedores/claude/modelos`)).corpo.codigo, 'NAO_TESTADO');
  const sem = (await pedir('GET', `${b}/efetivo?canal=jvc&etapa=roteiro`)).corpo;
  assert.equal(sem.nivel, 'padrao');
  assert.equal(sem.verificado, false, 'sem descoberta o padrão não é dado como verificado');
  const testado = (await pedir('POST', `${b}/testes`, {})).corpo;
  assert.deepEqual(testado.provedores.map((p: { id: string; estado: string; modelos: number }) => [p.id, p.estado, p.modelos]), [['claude', 'disponivel', 4], ['codex', 'sem_login', 1], ['agy', 'indisponivel', 0]]);
  assert.ok(testado.provedores.every((p: { testadoEm: string }) => p.testadoEm));
  const listaClaude = (await pedir('GET', `${b}/provedores/claude/modelos`)).corpo;
  assert.deepEqual(listaClaude.modelos.map((m: { id: string; proibido: boolean }) => [m.id, m.proibido]), [['haiku', false], ['sonnet', false], ['opus', false], ['fable', true]]);
  assert.equal(JSON.stringify(testado).match(/key|chave|token|secret/i), null, 'nenhuma chave aparece no status');
  assert.equal((await pedir('POST', `${b}/testes`, { provedor: 'nao-existe' })).status, 404);

  // Presets padrão: sem Fable, Haiku/Sonnet por padrão, Opus só no roteiro, e conferidos contra a descoberta.
  const padrao = (await pedir('GET', `${b}/presets`)).corpo.padroes;
  assert.ok(Object.values(padrao).every((p: any) => !/fable/i.test(p.modelo)));
  assert.deepEqual(Object.entries(padrao).filter(([, p]: any) => /opus/i.test(p.modelo)).map(([k]) => k), ['roteiro']);
  const rot = (await pedir('GET', `${b}/efetivo?canal=jvc&etapa=roteiro`)).corpo;
  assert.deepEqual([rot.nivel, rot.preset.modelo, rot.verificado], ['padrao', 'opus', true]);
  assert.equal((await pedir('GET', `${b}/efetivo?canal=jvc&etapa=selecao_midia`)).corpo.preset.modelo, 'haiku');

  // Validações: Fable proibido, Opus sem justificativa, modelo ou esforço não descobertos, autor obrigatório.
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'fable', esforco: 'high' })).corpo.codigo, 'MODELO_PROIBIDO');
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'opus', esforco: 'high' })).corpo.codigo, 'OPUS_SEM_JUSTIFICATIVA');
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'inventado', esforco: 'high' })).corpo.codigo, 'MODELO_NAO_DESCOBERTO');
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'haiku', esforco: 'xhigh' })).corpo.codigo, 'MODELO_NAO_DESCOBERTO');
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'agy', modelo: 'x', esforco: 'low' })).corpo.codigo, 'MODELO_NAO_DESCOBERTO', 'provedor indisponível');
  assert.equal((await pedir('POST', `${b}/presets`, { escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'haiku', esforco: 'low' })).corpo.codigo, 'AUTOR_INVALIDO');

  // Precedência global < canal < etapa (o mais específico vence; o preset vencedor vale inteiro).
  assert.equal((await salvar({ escopo: 'global', etapa: 'qa', provedor: 'claude', modelo: 'haiku', esforco: 'low' })).status, 201);
  const ef = async (etapa: string, canal = 'jvc') => (await pedir('GET', `${b}/efetivo?canal=${canal}&etapa=${etapa}`)).corpo;
  assert.deepEqual([(await ef('qa')).nivel, (await ef('qa')).preset.modelo], ['global', 'haiku']);
  assert.equal((await salvar({ escopo: 'canal', canal: 'jvc', provedor: 'claude', modelo: 'sonnet', esforco: 'high' })).status, 201);
  assert.deepEqual([(await ef('qa')).nivel, (await ef('qa')).preset.modelo], ['canal', 'sonnet'], 'canal vence global');
  assert.deepEqual([(await ef('qa', 'outro')).nivel, (await ef('qa', 'outro')).preset.modelo], ['global', 'haiku'], 'outro canal não é afetado');
  assert.equal((await salvar({ escopo: 'etapa', canal: 'jvc', etapa: 'qa', provedor: 'codex', modelo: 'gpt-x', esforco: 'low' })).status, 201);
  assert.deepEqual([(await ef('qa')).nivel, (await ef('qa')).preset.provedor, (await ef('qa')).preset.modelo], ['etapa', 'codex', 'gpt-x'], 'etapa vence canal');
  assert.equal((await ef('motion')).preset.modelo, 'sonnet', 'outra etapa do canal segue o preset do canal');
  assert.equal((await pedir('POST', `${b}/presets/remover`, { autor: 'samuel', escopo: 'etapa', canal: 'jvc', etapa: 'qa' })).corpo.removido, true);
  assert.equal((await ef('qa')).nivel, 'canal', 'removido o override, volta ao canal');
  assert.equal((await pedir('GET', `${b}/efetivo?canal=jvc&etapa=Maiuscula`)).status, 400);

  // Alternativo: só vale com autorização explícita e registrada.
  const comAlt = { escopo: 'etapa', canal: 'jvc', etapa: 'roteiro', provedor: 'claude', modelo: 'opus', esforco: 'high', justificativa: 'Padrão narrativo em construção.', alternativo: { provedor: 'claude', modelo: 'sonnet', esforco: 'high' } };
  assert.equal((await salvar(comAlt)).corpo.codigo, 'AUTOR_INVALIDO', 'sem autorizadoPor');
  assert.equal((await salvar({ ...comAlt, autorizadoPor: 'samuel' })).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await salvar({ ...comAlt, alternativo: { provedor: 'claude', modelo: 'fable', esforco: 'high' }, autorizadoPor: 'samuel', confirmado: true })).corpo.codigo, 'MODELO_PROIBIDO');
  const ok = await salvar({ ...comAlt, autorizadoPor: 'samuel', confirmado: true });
  assert.equal(ok.status, 201, JSON.stringify(ok.corpo));
  assert.equal(ok.corpo.alternativo.autorizadoPor, 'samuel');
  assert.equal((await ef('roteiro')).alternativo.modelo, 'sonnet');
  assert.equal((await ef('roteiro', 'sem-alt')).alternativo, null, 'o padrão nunca traz alternativo autorizado');

  // Modelo e esforço efetivos gravados na execução (pela rota de execução da Execution port) e no handoff.
  const pedidoExec = (videoId: string, etapa: string, extra: Record<string, unknown> = {}) => ({
    videoId, etapa, titulo: videoId, canal: 'jvc', ...extra,
    handoff: { ids: [videoId], caminhos: [], delta: 'Fazer a etapa', criterioDePronto: 'Pronto', limites: 'Sem publicar.', destino: 'episodios/V1' },
  });
  const exec = await pedir('POST', '/api/morph/execucao/execucoes', pedidoExec('jvc-ep001', 'roteiro'));
  assert.equal(exec.status, 202, JSON.stringify(exec.corpo));
  assert.deepEqual([exec.corpo.modelo.provedor, exec.corpo.modelo.modelo, exec.corpo.modelo.esforco, exec.corpo.modelo.nivel, exec.corpo.modelo.motivo], ['claude', 'opus', 'high', 'etapa', 'preset']);
  const refId = exec.corpo.ref.id;
  const gravado = (await pedir('GET', `${b}/execucoes/${refId}`)).corpo;
  assert.equal(gravado.tentativas.length, 1);
  assert.equal(gravado.efetivo.modelo, 'opus');
  const repetido = await pedir('POST', '/api/morph/execucao/execucoes', pedidoExec('jvc-ep001', 'roteiro'));
  assert.equal(repetido.corpo.modelo.tentativa, 1, 'repetir não duplica o registro');
  const semCanal = await pedir('POST', '/api/morph/execucao/execucoes', pedidoExec('jvc-ep002', 'qa', { canal: undefined }));
  assert.equal(semCanal.status, 202);
  assert.equal(semCanal.corpo.modelo, undefined, 'sem canal a execução segue como antes');

  // Presets que mudam depois não reescrevem o que foi efetivo naquela execução.
  assert.equal((await salvar({ escopo: 'etapa', canal: 'jvc', etapa: 'roteiro', provedor: 'claude', modelo: 'sonnet', esforco: 'low' })).status, 201);
  assert.equal((await pedir('GET', `${b}/execucoes/${refId}`)).corpo.efetivo.modelo, 'opus');

  // Limite de uso: troca para o alternativo autorizado, registra a troca, e para por aí.
  const lim = await pedir('POST', `${b}/execucoes/${refId}/limite`, { detalhe: 'usage limit reached' });
  assert.equal(lim.status, 201, JSON.stringify(lim.corpo));
  assert.equal(lim.corpo.tentativas.length, 2);
  const troca = lim.corpo.tentativas[1];
  assert.deepEqual([troca.tentativa, troca.motivo, troca.deModelo, troca.modelo, troca.esforco, troca.detalhe], [2, 'limite_de_uso', 'opus', 'sonnet', 'high', 'usage limit reached']);
  assert.equal(lim.corpo.efetivo.modelo, 'sonnet');
  assert.ok(fake.chamadas.includes(`retomar:${refId}:claude/sonnet/high`), 'a execução recebeu o alternativo pela Execution port');
  const outra = await pedir('POST', `${b}/execucoes/${refId}/limite`, { detalhe: 'de novo' });
  assert.equal(outra.status, 409);
  assert.equal(outra.corpo.codigo, 'SEM_ALTERNATIVO_AUTORIZADO');
  const depois = (await pedir('GET', `${b}/execucoes/${refId}`)).corpo;
  assert.equal(depois.efetivo.modelo, 'sonnet', 'o bloqueio não troca de novo');
  assert.deepEqual(depois.tentativas.map((x: { motivo: string }) => x.motivo), ['preset', 'limite_de_uso', 'limite_sem_alternativo']);

  // Sem alternativo autorizado: nada é trocado, o bloqueio fica registrado.
  const e2 = await pedir('POST', `${b}/execucoes`, { execucaoId: 'exec-sem-alt', canal: 'outro', etapa: 'motion' });
  assert.equal(e2.status, 201);
  const sa = await pedir('POST', `${b}/execucoes/exec-sem-alt/limite`, {});
  assert.equal(sa.status, 409);
  assert.equal(sa.corpo.codigo, 'SEM_ALTERNATIVO_AUTORIZADO');
  const g2 = (await pedir('GET', `${b}/execucoes/exec-sem-alt`)).corpo;
  assert.equal(g2.efetivo.modelo, 'sonnet');
  assert.deepEqual(g2.tentativas.map((x: { motivo: string }) => x.motivo), ['preset', 'limite_sem_alternativo']);
  assert.equal((await pedir('POST', `${b}/execucoes/nao-existe/limite`, {})).status, 404);

  // A troca só vale se a execução realmente recebe o alternativo.
  assert.equal((await salvar({ escopo: 'etapa', canal: 'cx', etapa: 'motion', provedor: 'claude', modelo: 'haiku', esforco: 'medium', alternativo: { provedor: 'claude', modelo: 'sonnet', esforco: 'low' }, autorizadoPor: 'samuel', confirmado: true })).status, 201);
  // (a) execução avulsa, sem execução real em andamento: bloqueada, nada trocado.
  await pedir('POST', `${b}/execucoes`, { execucaoId: 'avulsa-1', canal: 'cx', etapa: 'motion' });
  const avulsa = await pedir('POST', `${b}/execucoes/avulsa-1/limite`, { detalhe: 'limite' });
  assert.equal(avulsa.status, 409);
  assert.equal(avulsa.corpo.codigo, 'SEM_CAMINHO_DE_RETOMADA');
  const ga = (await pedir('GET', `${b}/execucoes/avulsa-1`)).corpo;
  assert.equal(ga.efetivo.modelo, 'haiku');
  assert.deepEqual(ga.tentativas.map((x: { motivo: string }) => x.motivo), ['preset', 'limite_sem_retomada']);
  // (b) execução real, mas a porta falha: nada é trocado; ao voltar, a troca acontece e é encaminhada.
  const real = await pedir('POST', '/api/morph/execucao/execucoes', pedidoExec('cx-ep001', 'motion', { canal: 'cx' }));
  const realId = real.corpo.ref.id;
  assert.equal(real.corpo.modelo.modelo, 'haiku');
  const antesChamadas = fake.chamadas.length;
  fake.indisponivel = true;
  const falha = await pedir('POST', `${b}/execucoes/${realId}/limite`, { detalhe: 'limite' });
  fake.indisponivel = false;
  assert.equal(falha.status, 503);
  assert.equal((await pedir('GET', `${b}/execucoes/${realId}`)).corpo.tentativas.length, 1, 'porta falhou: nada registrado como trocado');
  assert.equal(fake.chamadas.slice(antesChamadas).some(c => c.startsWith('retomar:')), false);
  const certo = await pedir('POST', `${b}/execucoes/${realId}/limite`, { detalhe: 'limite' });
  assert.equal(certo.status, 201);
  assert.equal(certo.corpo.efetivo.modelo, 'sonnet');
  assert.ok(fake.chamadas.includes(`retomar:${realId}:claude/sonnet/low`));
});

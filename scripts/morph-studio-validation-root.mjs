import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { dnaLegado } from '../dist/server/src/morph/dna.js';
import { canonico } from '../dist/server/src/morph/dna-compilador.js';

const sourceRoot = resolve(process.argv[2] ?? 'T:/TARS-BRAIN');
const scratchRoot = resolve(process.argv[3] ?? '');
if (!isAbsolute(sourceRoot) || !isAbsolute(scratchRoot) || scratchRoot === resolve(sourceRoot) || !scratchRoot.startsWith(resolve(tmpdir()) + sep)) {
  throw new Error('Passe uma raiz de origem absoluta e um destino novo sob a pasta temporária do host.');
}
const channelFolder = '04-jardim-vertical-em-casa';
const channelId = 'jardim-vertical-em-casa';
const source = join(sourceRoot, '02-projetos', 'CANAIS', channelFolder, 'canal', 'canal-dna.json');
const rawBytes = await readFile(source);
const raw = JSON.parse(rawBytes.toString('utf8').replace(/^\uFEFF/, ''));
if (raw.channel_id !== channelId || raw.contract !== 'canal-dna') throw new Error('DNA de origem não corresponde ao canal esperado.');
const rawHash = createHash('sha256').update(rawBytes).digest('hex');
const sections = dnaLegado(raw);
const now = new Date().toISOString();
const versionBase = {
  contract: 'morph-dna', schema_version: 1, channel_id: channelId, versao: 1, parentVersao: null,
  origem: 'IMPORTACAO', aprovadoPor: 'fixture-tecnica-scratch', criadoEm: now,
  nota: 'Fixture efêmera de validação OCE-58/OCE-76; não é migração nem aprovação do canal real.',
  camposAlterados: Object.keys(sections).sort(), secoes: sections,
};
const version = { ...versionBase, hash: createHash('sha256').update(canonico(versionBase)).digest('hex') };
const episodeId = `jvc-studio-check-${Date.now()}`;
const episodeFolder = `episodios/${episodeId}`;
const brainChannels = join(scratchRoot, '02-projetos', 'CANAIS');
const channelRoot = join(brainChannels, channelFolder);
const episodeRoot = join(channelRoot, episodeFolder);
const dirs = [join(channelRoot, 'canal', 'dna'), join(episodeRoot, 'DOCS'), join(episodeRoot, 'CAPA'), join(episodeRoot, 'RENDER'), join(episodeRoot, '_WORK'), join(episodeRoot, '_backup')];
await Promise.all(dirs.map(path => mkdir(path, { recursive: true })));
const channel = {
  contract: 'morph-canal', schema_version: 1, channel_id: channelId, nome: raw.name,
  nomes_anteriores: [], etapa: 'ativo', idioma: 'pt-BR', perfil: {}, versao: 1, criado_em: now, atualizado_em: now,
};
const manifest = {
  contract: 'morph-episodio', schema_version: 2, channel_id: channelId, episode_id: episodeId,
  title: 'Validação isolada de retomada do Production Studio', production_status: 'em_producao',
  legacy_paths: [], active_version: null, docs: {}, cover: { final: null, candidates: [] },
  render: { master: null, previews: [] }, asset_catalog_path: null, motor: null,
};
const writeJson = async (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
await writeJson(join(channelRoot, 'canal', 'canal.json'), channel);
await writeJson(join(channelRoot, 'canal', 'dna', 'dna-v0001.json'), version);
await writeJson(join(channelRoot, 'canal', 'dna', 'vigente.json'), { contract: 'morph-dna-vigente', channel_id: channelId, versao: 1, hash: version.hash, atualizadoEm: now });
await writeJson(join(episodeRoot, 'episodio.json'), manifest);
await writeJson(join(scratchRoot, 'MORPH-VALIDATION-PROVENANCE.json'), {
  kind: 'scratch-only-validation-fixture', createdAt: now, sourceRoot,
  sourceFile: '02-projetos/CANAIS/04-jardim-vertical-em-casa/canal/canal-dna.json',
  sourceSha256: rawHash, derivedChannelId: channelId, derivedDnaVersion: 1,
  derivedDnaSha256: version.hash, validationEpisodeId: episodeId,
  writesAreScratchOnly: true, officialChannelModified: false, officialEpisodeCreated: false,
  note: 'Minimal canonical copy of the DNA-derived fields and an isolated validation manifest; not a production migration.',
});
console.log(JSON.stringify({ scratchRoot, channelId, episodeId, sourceSha256: rawHash, dnaSha256: version.hash }, null, 2));

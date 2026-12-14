import { createHash } from 'node:crypto';
import type { EditorRenderSnapshot } from '../../../shared/morph.js';
import { caminhoAssetEditorValido, vincularAcervoAoManifesto } from '../../../shared/morph-editor-paths.js';
import { canonico } from './validacao.js';

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_SNAPSHOT = 2_000_000;
export const MAX_EDITOR_ASSET_BYTES = 64_000_000;
export const MAX_EDITOR_ASSETS_BYTES = 96_000_000;

export class EditorRenderErro extends Error {
  constructor(readonly status: number, readonly codigo: string, mensagem: string) { super(mensagem); }
}

export function hashEditorInput(input: Omit<EditorRenderSnapshot, 'inputHash'>): string {
  return createHash('sha256').update(canonico(input)).digest('hex');
}

/** Strict allowlist for the editor job. It contains no machine paths or credentials. */
export function validarEditorSnapshot(value: unknown): EditorRenderSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new EditorRenderErro(400, 'EDITOR_INVALIDO', 'Snapshot editor inválido.');
  const x = value as Record<string, unknown>;
  if (typeof x.projectId !== 'string' || !ID.test(x.projectId) || typeof x.revisionId !== 'string' || !ID.test(x.revisionId) ||
      typeof x.operationId !== 'string' || !ID.test(x.operationId) || typeof x.inputHash !== 'string' || !SHA.test(x.inputHash)) {
    throw new EditorRenderErro(400, 'EDITOR_IDENTIFICADOR_INVALIDO', 'projectId, revisionId, operationId ou inputHash inválido.');
  }
  if (x.operation !== 'preview' && x.operation !== 'regenerate_scene') throw new EditorRenderErro(400, 'EDITOR_OPERACAO_INVALIDA', 'Operação editor não permitida.');
  if (x.profile !== '480p') throw new EditorRenderErro(400, 'EDITOR_PERFIL_INVALIDO', 'O perfil editor permitido nesta fila é 480p.');
  if (!Array.isArray(x.sceneIds) || x.sceneIds.length > 100 || x.sceneIds.some(id => typeof id !== 'string' || !ID.test(id)) ||
      (x.operation === 'regenerate_scene' && (x.sceneIds.length !== 1 || !/^\d{1,6}$/.test(String(x.sceneIds[0])))) || (x.operation === 'preview' && x.sceneIds.length !== 0)) {
    throw new EditorRenderErro(400, 'EDITOR_CENAS_INVALIDAS', 'Preview não recebe cenas; regeneração exige exatamente uma cena.');
  }
  if (!x.snapshot || typeof x.snapshot !== 'object' || Array.isArray(x.snapshot) || Buffer.byteLength(canonico(x.snapshot)) > MAX_SNAPSHOT) {
    throw new EditorRenderErro(413, 'EDITOR_SNAPSHOT_GRANDE', 'Snapshot inválido ou maior que 2 MB.');
  }
  if (!Array.isArray(x.assets) || x.assets.length > 100) throw new EditorRenderErro(400, 'EDITOR_ASSETS_INVALIDOS', 'Manifesto allowlisted inválido.');
  const seen = new Set<string>();
  const assets = x.assets.map((asset: unknown) => {
    if (!asset || typeof asset !== 'object' || Array.isArray(asset)) throw new EditorRenderErro(400, 'EDITOR_ASSET_INVALIDO', 'Asset inválido.');
    const a = asset as Record<string, unknown>;
    if (typeof a.id !== 'string' || !ID.test(a.id) || seen.has(a.id) || typeof a.sha256 !== 'string' || !SHA.test(a.sha256) ||
        !caminhoAssetEditorValido(a.relativePath)) {
      throw new EditorRenderErro(400, 'EDITOR_ASSET_INVALIDO', 'Asset precisa de id único, SHA-256 e caminho relativo seguro.');
    }
    seen.add(a.id);
    return { id: a.id, sha256: a.sha256, relativePath: a.relativePath };
  });
  const result: EditorRenderSnapshot = {
    projectId: x.projectId, revisionId: x.revisionId, inputHash: x.inputHash, operationId: x.operationId,
    operation: x.operation, sceneIds: [...x.sceneIds] as string[], profile: '480p', snapshot: x.snapshot as Record<string, unknown>, assets,
  };
  const { inputHash, ...unsigned } = result;
  if (hashEditorInput(unsigned) !== inputHash) throw new EditorRenderErro(409, 'EDITOR_HASH_DIVERGENTE', 'inputHash não corresponde ao snapshot imutável.');
  verificarVinculoAcervo(result.snapshot, assets);
  return result;
}

/** Authority binding: every path the Motor opens (`acervo[*].caminho`) must match exactly one allowlisted asset (path + id + SHA). */
export function verificarVinculoAcervo(snapshot: unknown, assets: { id: string; sha256: string; relativePath: string }[]): void {
  const problema = vincularAcervoAoManifesto(snapshot, assets);
  if (problema) throw new EditorRenderErro(422, 'EDITOR_ACERVO_DIVERGENTE', `Snapshot não vinculado ao manifesto allowlisted: ${problema}`);
}

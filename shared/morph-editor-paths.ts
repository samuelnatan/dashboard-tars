/**
 * Contrato único de caminhos de asset do snapshot editor (OCE-66/OCE-67).
 * Importado pela UI (TimelineMorph) e pelo servidor (editor-contract, executor): as duas pontas aceitam exatamente o mesmo conjunto.
 *
 * Aceito (sempre relativo ao projeto MORPH, separador `/`, sem normalização silenciosa):
 *  - `assets/…`, `midia/…`, `cenas/…`, `saida/…` (namespaces históricos);
 *  - `media/shots/<arquivo>.mp4` (um único nível, como o manifesto canônico do Brain);
 *  - `audio/narracao.wav` (nome fixo).
 * Recusado: vazio, NUL, barra invertida, absoluto, letra de unidade, segmento vazio/`.`/`..`, caracteres fora de [A-Za-z0-9._/-],
 * mais de 240 caracteres e qualquer outro prefixo.
 */
const CARACTERES = /^[A-Za-z0-9._/-]{1,240}$/;
const NAMESPACES = /^(assets|midia|cenas|saida)\//;
const SHOT = /^media\/shots\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/;
const NARRACAO = 'audio/narracao.wav';

export function caminhoAssetEditorValido(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !valor || valor.includes('\0') || valor.includes('\\') || valor.startsWith('/') || /^[A-Za-z]:/.test(valor)) return false;
  if (!CARACTERES.test(valor) || valor.split('/').some(p => !p || p === '.' || p === '..')) return false;
  return NAMESPACES.test(valor) || SHOT.test(valor) || valor === NARRACAO;
}

export interface AssetEditorRef { id: string; sha256: string; relativePath: string }

const SHA256 = /^[a-f0-9]{64}$/;
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Vincula `snapshot.acervo[*].caminho` (o que o Motor abre) ao manifesto allowlisted do job editor.
 * Regras (devolve a primeira violação em texto, ou `null` quando o vínculo é exato):
 *  - todo `caminho` presente é um caminho canônico válido (`caminhoAssetEditorValido`; já é a forma normalizada);
 *  - o manifesto não repete `relativePath` e o acervo não aponta dois itens para o mesmo caminho (comparação sem distinguir caixa,
 *    porque a cópia do executor roda em Windows);
 *  - cada `caminho` corresponde EXATAMENTE a um asset do manifesto, com o mesmo id do item do acervo e, se o item traz `sha256`, o mesmo SHA;
 *  - nenhum asset do manifesto fica sem referência no acervo (nada é gravado na cópia sem o snapshot usar);
 *  - se `snapshot.ativos` existir, o SHA dos ids em comum bate com o manifesto.
 * Itens do acervo sem `caminho` (ex.: efeitos internos) não abrem arquivo e não entram no vínculo.
 */
export function vincularAcervoAoManifesto(snapshot: unknown, assets: readonly AssetEditorRef[]): string | null {
  const doc = objeto(snapshot) ? snapshot : {};
  if (doc.acervo !== undefined && !objeto(doc.acervo)) return 'snapshot.acervo precisa ser um objeto.';
  const acervo = (doc.acervo ?? {}) as Record<string, unknown>;
  const porCaminho = new Map<string, AssetEditorRef>();
  for (const asset of assets) {
    const chave = asset.relativePath.toLowerCase();
    if (porCaminho.has(chave)) return `Manifesto repete o caminho ${asset.relativePath}.`;
    porCaminho.set(chave, asset);
  }
  const usados = new Set<string>();
  const vistos = new Set<string>();
  for (const [id, item] of Object.entries(acervo)) {
    if (!objeto(item)) return `Item ${id} do acervo inválido.`;
    if (item.caminho === undefined) continue;
    const caminho = item.caminho;
    if (!caminhoAssetEditorValido(caminho)) return `Item ${id} do acervo tem caminho fora do contrato editor.`;
    const chave = caminho.toLowerCase();
    if (vistos.has(chave)) return `Caminho ${caminho} referenciado por mais de um item do acervo (ambíguo).`;
    vistos.add(chave);
    const asset = porCaminho.get(chave);
    if (!asset || asset.relativePath !== caminho) return `Item ${id} do acervo referencia ${caminho}, ausente do manifesto allowlisted.`;
    if (asset.id !== id) return `Item ${id} do acervo referencia o asset ${asset.id}; ids precisam coincidir.`;
    if (item.sha256 !== undefined && (typeof item.sha256 !== 'string' || !SHA256.test(item.sha256.toLowerCase()) || item.sha256.toLowerCase() !== asset.sha256)) {
      return `SHA do item ${id} do acervo diverge do manifesto.`;
    }
    usados.add(asset.id);
  }
  for (const asset of assets) if (!usados.has(asset.id)) return `Asset ${asset.id} do manifesto não é referenciado por snapshot.acervo.`;
  if (doc.ativos !== undefined) {
    if (!Array.isArray(doc.ativos)) return 'snapshot.ativos precisa ser uma lista.';
    const porId = new Map(assets.map(a => [a.id, a.sha256]));
    for (const ativo of doc.ativos) {
      if (!objeto(ativo) || typeof ativo.id !== 'string') return 'snapshot.ativos contém item inválido.';
      const sha = porId.get(ativo.id);
      if (sha !== undefined && ativo.sha256 !== sha) return `SHA do ativo ${ativo.id} diverge do manifesto.`;
    }
  }
  return null;
}

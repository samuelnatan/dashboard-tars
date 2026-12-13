# Arquivos e manifestos canônicos (OCE-60)

Módulo `server/src/morph/arquivos*`. Somente leitura: o TARS-BRAIN é a fonte de verdade do conteúdo; o SQLite guarda só estado operacional. A migração real é a OCE-76.

## Estrutura canônica

```text
CANAIS/<NN-canal>/
  canal/canal-dna.json          # identidade do canal (channel_id)
  _ASSETS/sha256/<2>/<hash>     # blobs imutáveis, endereçados por hash
  episodios/<pasta>/
    episodio.json               # manifesto (um vídeo = um ID = um manifesto)
    DOCS/  CAPA/  RENDER/       # entregáveis
    _WORK/<vNNN>/versao.json    # evidência técnica (montagem, assets, projeto do motor)
    _backup/                    # evidência
```

Entregáveis (`DOCS`, `CAPA`, `RENDER`) ficam separados da evidência técnica (`_WORK`, `_backup`). O nome da pasta não é identidade: a identidade é `episode_id`.

## Schemas de manifesto

- `legado-v1`: o `episodio.json` atual do Jardim Vertical (`schema_version: 1`), lido sem alteração.
- `morph-episodio-v2`: `contract: "morph-episodio"`, `schema_version: 2`. Mesmos campos do v1, mais `legacy_paths` (pastas legadas do mesmo vídeo) e `motor: { project_id, path }` (liga ao `projeto.json` do motor; o validador confere id e `episode_id`).
- Versão corrente: `active_version.id` do manifesto, nunca data de modificação.
- Ativos: `{ asset_id, sha256, path? }` em `versao.json`. Sem `path`, o blob é `_ASSETS/sha256/<2>/<hash>`. Revisões referenciam o hash; nada é copiado por revisão.
- Mesmo `episode_id` em duas pastas só vira um episódio se o manifesto canônico declara a pasta legada em `legacy_paths`; senão é `ID_DUPLICADO` (erro, 409) e nada é escolhido.

## API (GET, atrás da validação de Host)

Base `/api/morph/arquivos/canais`:

| Rota | Retorno |
| --- | --- |
| `/` | canais com `canal/canal-dna.json` |
| `/:canal/episodios` | episódios por ID (legado e canônico sem duplicar) e problemas |
| `/:canal/episodios/:id` | manifesto normalizado e mapa de caminhos (classe entregável/evidência/canal) |
| `/:canal/episodios/:id/validacao[?hashes=1]` | problemas: `ARQUIVO_AUSENTE`, `CAMINHO_INSEGURO`, `HASH_DIVERGENTE`, `ID_INCONSISTENTE`, `VERSAO_AUSENTE`, `MOTOR_DIVERGENTE`, `ESTRUTURA_AUSENTE` (aviso) |
| `/:canal/episodios/:id/plano-migracao?destino=episodios/<nova>[&hashes=1]` | dry-run: mapa origem→destino, dependências, hashes, rollback (mapa inverso) |

## Segurança de paths

Caminhos de manifesto e de requisição são relativos à raiz do canal, com `/`. Recusados: `..`, absoluto, unidade (`C:`), barra invertida, NUL. Toda leitura resolve `realpath` e exige que fique dentro da raiz; link simbólico ou junction que aponta para fora é `CAMINHO_INSEGURO`, e o plano de migração lista links sem seguir.

## Migração (contrato para a OCE-76)

Todo passo exige: mapa origem→destino, verificação de dependências, sha256 antes e depois, e rollback pelo mapa inverso. O plano desta issue não grava; a execução fica na OCE-76.

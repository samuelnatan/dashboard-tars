# OCE-66 EP05 real scratch validation

## Scope and result

The approved validation target is the OCE-58/OCE-76 scratch root and its existing EP05 fixture. The single-preview authorization was confirmed by the coordinator; this run stopped before any document mutation or queue claim because the scratch EP05 manifest exposes no OCE-67 allowlisted assets. No render, retry, revision, preview artifact, or private playback URL was created.

On 2026-12-14, branch `samuelnatan/morph-oce66-timeline` was reconciled with `origin/main` by merging `894fbdf09d40fd104609b9c80219a13fc9e1210b` (PR #63) into `1a66766b81b2d3782e8ae311dfcdfc44d90b7b6e`. `npm run build`, web lint, web typecheck, focused UI tests (7/7), and the editor/revision/timeline server tests (15/15) passed. Build warnings remain for the >500 kB client chunk and the existing ineffective dynamic import in `LeitorMarkdown.tsx`.

## Scratch preflight evidence

- Root: `C:\Users\Sam\AppData\Local\Temp\morph-oce58-validation-20261213-234508`; isolated DB: `state\painel.db`. The root has no reparse points. The canonical channel source was not accessed or modified by this run.
- Channel `jardim-vertical-em-casa`, episode `jvc-ep005`, scratch project `20261214-001040-jardim-vertical-com-folhas-amarelas-como`; the smoke episode `jvc-studio-check-1797216309213` remains untouched.
- Scratch DNA-derived source copy SHA-256: `7ea01cf0d4bcb85d48410c5418431cd9cd8d7433f931110e8840f5f97828561b`; scratch EP05 source manifest SHA-256: `cd57b60c31e9955686f7cfcfe1048d4044fa49ac29147766ea2c6c76c93a5d78`; derived canonical scratch episode manifest SHA-256: `fef125094e08303edd2eced47683961fb8be1ee9e0440acc6c99b04b3ab141ba`.
- Source timeline asset manifest SHA-256: `b3d431c2095d268a962554b702772daef85b532aa25066d3246bd06d25237229`; literal concat list SHA-256: `b92e790b9844b9e4e8f95ac792a6a9da36eb62c37bad39c261912a18833efc6e`; all 57 scratch MP4s under the MORPH project directory match the manifest (57/57); narration `audio/narracao.wav` SHA-256: `04f7f4efd735ede76a8b726844fc6ccd1eb38cbd5d1d13340fcbb1ebe9bccc93` matches. The unedited timeline document remains version 0, SHA-256 `0090e068f7bdbaf71ab697ea9c4696b875a4b5a3ec3a94515831af04c9d1b29f`.
- Read-only SQLite query immediately before validation: `render_job=0`, `tarefa_pendente=0`, `morph_editor_render_jobs=0`, `morph_rascunhos=0`, `morph_timeline_invalidacoes=0`, `morph_prod_videos=1` (smoke only). Remote SSH probe via alias `sampc` found `active_scope_processes=0` and `scoped_listeners=0` for the configured render/Motor ports. Current remote `MOTOR_MORPH.pyw` SHA-256 is `d983e295fb59a499c389559e000e3ea44b3b0cb2523d6a1fcd242674a3fb777a`; `iniciar-motor.py` SHA-256 is `853e7cb470a500a266d75a83a0bf830483a9dc7647d4cd0ba2b891eb853b19b6`.

## Blocking contract

The built `Arquivos.episodio('jardim-vertical-em-casa', 'jvc-ep005')` normalizer, run read-only with `BRAIN_ROOT` represented by the scratch root, returned `activeVersion: null` and `assets: []`. This matches `active_version: null` in the scratch EP05 manifest; no `selected_assets` version exists. Although the 57 video shots and narration are present and hash-verified in the MORPH project, `TimelineMorph.enfileirarEditor` requires every `documento.acervo` asset ID and SHA to appear in this OCE-67 allowlist before it creates/saves the preview snapshot. It will reject the fixture before job creation, so dispatching would require inventing or bypassing the approved asset manifest.

No Dashboard/Motor was started and no timeline or revision was changed. The remaining prerequisite is an OCE-67 scratch revision/manifest for this fixture, created through the canonical revision/asset selection flow, whose `selected_assets` IDs and SHA-256 values map to the existing scratch project assets; do not set `active_version` or fabricate a manifest by hand. After that fixture is released again, repeat the zero-job and executor gate, then run the one authorized preview once.

There is no received artifact to probe, decode, visually QA, or play in the Dashboard, and no preview link is available. The original channel and the official EP05 remain unchanged.

## Second gate: asset path contract (2026-12-14, read-only, no mutation)

The coordinator authorized hand-authoring the `active_version` + version JSON in the isolated scratch only. Before writing anything, a read-only dry run of the exact checks that run before enqueue found a second, deterministic blocker. Nothing was written: no manifest, no revision, no copy into the channel root, no job, no SamPC call. The scratch DB still has `render_job=0`, `morph_editor_render_jobs=0`, `morph_rascunhos=0`, `morph_revisoes_indice=0`.

- Asset integrity: the timeline `acervo` has 58 entries (57 video shots `m_cena000..m_cena056` + audio `m_voz`). All 58 files resolve inside the scratch root, none is a symlink, and all 58 SHA-256 values match the `impressao` recorded in the document (58/58). Largest file 48,686,444 B (narration) vs the 64,000,000 B per-file limit; total 84,364,337 B vs the 96,000,000 B aggregate limit. Both limits pass.
- Mismatch: every `acervo[*].caminho` is `media/shots/<shot>.mp4` (57) or `audio/narracao.wav` (1). `TimelineMorph.tsx` `caminhoRelativoSeguro` (line 45) and the server `validarEditorSnapshot` (`editor-contract.ts` line 43) accept an editor asset `relativePath` only under `assets/`, `midia/`, `cenas/` or `saida/`. The UI throws "O caminho do asset não é relativo ao projeto MORPH." for 58/58 assets before any revision or job is created, so the real Motor project layout cannot be enqueued through the editor path regardless of the manifest.
- Why not work around it: `executor.ts` (line 333) writes each asset at `relativePath` inside the disposable project copy, while the snapshot `linha_do_tempo.json` still points at `media/shots/...`. Rewriting `relativePath` to `midia/...` would put files where the timeline does not look, and rewriting the document `caminho` would change the Motor project fixture, which was not authorized.
- Second manifest constraint (for when the path contract is fixed): `fixarAtivos` only copies from a manifest `selected_assets[].path` that resolves under the channel root, and the editor always reads `_ASSETS/sha256/<xx>/<sha256>` under the channel root. The 58 files currently live under `motor-data/`, outside the channel root, so the manifest path would require a verified copy of the 58 files into the scratch channel tree first.

Required decision before any further mutation: either (a) widen the allowed prefixes in both validators (and map `relativePath` consistently with the document `caminho`) in PR #62, or (b) explicitly authorize a scratch-only fixture whose document paths use an allowed prefix. No preview was enqueued and no private preview link exists.

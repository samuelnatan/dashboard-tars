import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sha256 } from '../src/review-outbox.js';

export async function prepararFixtureLeitor(raiz: string) {
  const projeto = 'e2e-generico';
  const trabalho = 'reader';
  const revisao = 'review-reader-fixture';
  const pastaTrabalho = join(raiz, '02-projetos', projeto, trabalho);
  const docs = join(pastaTrabalho, 'DOCS');
  const pastaRevisao = join(docs, 'revisoes', revisao);
  await mkdir(pastaRevisao, { recursive: true });
  await writeFile(join(pastaTrabalho, 'trabalho.json'), JSON.stringify({ project: projeto, work_id: trabalho }));
  const artefatos = await Promise.all(([
    ['narrado', 'ROTEIRO-NARRADO.md', '# Uma semente no jardim\n\n*v002 · Fixture*\n\n## B01 — Abertura\n\nO jardim começa com uma semente.\n\nObserve o solo de perto.\n\n## CTA1 — Encerramento\n\nVolte amanhã para observar as folhas.\n'],
    ['estrutura', 'ESTRUTURA-NARRATIVA.md', '# Estrutura narrativa\n\n## B01\n\n**Gancho** · Uma semente inicia a história.\n\n## CTA1\n\n**Conclusão** · Observar as folhas.\n'],
  ] as const).map(async ([id, nome, conteudo]) => {
    await writeFile(join(docs, nome), conteudo);
    return { id, role: 'roteiro', version: 'v002', path: `${trabalho}/DOCS/${nome}`, sha256: sha256(conteudo) };
  }));
  const manifesto = {
    schema_version: 1, review_id: revisao, project: projeto, channel_id: projeto, video_id: trabalho,
    title: 'Uma semente no jardim', stage: 'roteiro', version: 'v002', status: 'aguardando_revisao',
    human_decision_required: true, created_at: '2026-12-05T15:00:00Z',
    source_manifest: `${trabalho}/trabalho.json`, primary_artifact: 'narrado', artifacts: artefatos,
    studio: { gate: 'G02', artifact_kinds: { estrutura: 'estrutura_narrativa' } },
    routing: { responsible_bot: 'MORPH-FIXTURE', linear_issue: 'TESTE-2', next_stage: 'locucao' },
  };
  await writeFile(join(pastaRevisao, `rev-${revisao}.json`), JSON.stringify(manifesto));
  return { projeto, revisao, artefatos };
}

import type { CheckTecnico, ParteTecnica } from '../../../shared/morph-qa.js';
import type { JobRender } from '../../../shared/morph.js';
import { problemasDoRelatorio } from './validacao.js';

/**
 * QA técnico: reconfere o relatório que a Render Farm já validou com FFprobe e `volumedetect` (doc 14) e acrescenta o que a
 * política da fila não cobre (resolução de entrega). Parte pura: recebe o job, não executa nada. Mesmo aprovado aqui, o
 * arquivo só é liberado se o QA criativo também aprovar.
 */
export function avaliarTecnico(job: JobRender | null, videoId: string, alturaMinima: number): ParteTecnica {
  if (!job) return vazio('O job de render não foi informado.');
  const fonte = { tipo: 'render_job' as const, jobId: job.id };
  if (job.estado !== 'concluido' || !job.saida) {
    return { ...vazio(`O job de render está ${job.estado}: só arquivo validado e disponível é avaliado.`), fonte };
  }
  const s = job.saida;
  const entradas = job.entradas ?? {};
  const doVideo = typeof entradas.video_id === 'string' ? entradas.video_id : typeof entradas.videoId === 'string' ? entradas.videoId : null;
  const checks: CheckTecnico[] = [];
  const problemas: string[] = [];
  const checar = (id: string, ok: boolean, detalhe: string): void => { checks.push({ id, ok, detalhe }); if (!ok) problemas.push(detalhe); };

  checar('video_do_job', doVideo === videoId, doVideo === videoId ? `O job é do vídeo ${videoId}.` : 'O job de render não é deste vídeo (entradas sem video_id igual).');
  // Reaplica a política da fila ao relatório guardado (integridade, duração, codecs, áudio e volume).
  const base = problemasDoRelatorio({ ...s, volume_medio_db: s.volume_medio_db }, entradas);
  checar('integridade_e_codecs', !base.some(p => /nome|caminho|vazio|sha256|codec|vídeo/.test(p)), base.filter(p => /nome|caminho|vazio|sha256|codec|vídeo/.test(p)).join('; ') || 'Arquivo íntegro, com codecs aceitos.');
  checar('duracao', !base.some(p => /duração/.test(p)), base.filter(p => /duração/.test(p)).join('; ') || `Duração de ${s.duracao_s} s dentro do esperado.`);
  checar('audio_presente', !base.some(p => /áudio|stream de áudio|mudo/.test(p)), base.filter(p => /áudio|mudo/.test(p)).join('; ') || (s.volume_medio_db === null ? 'Sem medida de volume.' : `Áudio presente (${s.volume_medio_db} dB médios).`));
  const video = s.streams.find(x => x.tipo === 'video');
  const altura = video?.altura ?? null;
  checar('resolucao', altura !== null && altura >= alturaMinima, altura === null ? 'Resolução desconhecida.' : altura >= alturaMinima ? `Resolução ${video?.largura}×${altura} (mínimo ${alturaMinima} px de altura).` : `Resolução ${video?.largura}×${altura} abaixo do mínimo de ${alturaMinima} px de altura.`);

  return {
    estado: problemas.length ? 'reprovado' : 'aprovado', fonte, checks, problemas,
    arquivo: { nome: s.nome, sha256: s.sha256, bytes: s.bytes, duracao_s: s.duracao_s, largura: video?.largura ?? null, altura, volume_medio_db: s.volume_medio_db },
  };
}

function vazio(motivo: string): ParteTecnica {
  return { estado: 'nao_medido', fonte: null, arquivo: null, checks: [], problemas: [motivo] };
}

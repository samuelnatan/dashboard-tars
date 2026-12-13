import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Canal, CanaisBrain, EtapaPiloto } from '../../shared/contrato.js';
import { cadastroBrain, texto } from './cadastro-brain.js';

export const jardimId = '04-jardim-vertical-em-casa';
const episodio = 'episodios/01-teste-da-mao/episodio.json';
const planoCta = 'episodios/01-teste-da-mao/integral-v006/planejamento/PLANO-CTA-V006.md';

const etapas = [
  ['Briefing e capa', 'jardim-briefing', 'Briefing registrado e escolha de capa confirmada. Arquivo final a identificar.'],
  ['Roteiro', 'jardim-roteiro', 'Roteiro V005 rev04 aprovado pelo Samuel.'],
  ['Voz', 'jardim-voz', 'Configuração 10 e take 03 aprovados.'],
  ['Cenas e legendas', 'jardim-cenas', 'Timing do corte estático aprovado. Mapa V006 registrado.'],
  ['Prévia', 'jardim-previa', 'Prévia 480p entregue para revisão.'],
  ['Master', 'jardim-master', 'Vídeo finalizado, com QA do master 1080p V006 rev02.'],
  ['Preparação da publicação', 'jardim-publicacao', 'Conferir capa final, créditos e direitos. Publicação exige confirmação do Samuel.'],
] as const;

async function lerJardim(pasta: string): Promise<Canal> {
  const [manifesto, esteira] = await Promise.all([
    readFile(join(pasta, jardimId, episodio), 'utf8'),
    readFile(join(pasta, jardimId, 'planejamento', 'ESTEIRA-01-A-10.md'), 'utf8'),
  ]);
  const doc = JSON.parse(manifesto);
  if (doc.schema_version !== 1 || doc.episode_id !== 'jvc-ep001' || doc.channel_id !== 'jardim-vertical-em-casa' ||
      typeof doc.title !== 'string' || typeof doc.production_status !== 'string' ||
      typeof doc.publication?.status !== 'string') throw new Error('Manifesto do piloto inválido.');

  const fluxo: EtapaPiloto[] = await Promise.all(etapas.map(async ([nome, skill, evidencia]) => {
    const guia = await readFile(join(pasta, '.agents', 'skills', skill, 'SKILL.md'), 'utf8')
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return '';
        throw error;
      });
    return { nome, skill, disponivel: guia.includes('name: ' + skill + '\n') ||
      guia.includes('name: ' + skill + '\r\n'), evidencia };
  }));
  const data = doc.publication.date;
  const publicado = doc.publication.status === 'publicado' && typeof data === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(data) && typeof doc.publication.url === 'string' &&
    /^https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//.test(doc.publication.url);
  const ficha = esteira.split(/^### /m).find(secao => secao.startsWith('02 ·'));
  const titulo = /^- \*\*Título(?: escolhido)?\.\*\* (.+)$/m.exec(ficha ?? '')?.[1];
  const decisao = /^- \*\*Próxima decisão\.\*\* (.+)$/m.exec(ficha ?? '')?.[1];
  const cta = await readFile(join(pasta, jardimId, planoCta), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return {
    id: jardimId, nome: 'Jardim Vertical em Casa', workspace: 'YT | Jardim Vertical',
    episodio: { titulo: doc.title, producao: doc.production_status, publicado,
      data: publicado ? data : null, url: publicado ? doc.publication.url : null,
      versao: typeof doc.active_version?.id === 'string' ? doc.active_version.id : null,
      revisao: typeof doc.active_version?.revision === 'string' ? doc.active_version.revision : null },
    fluxo,
    proximoEpisodio: titulo && decisao ? { titulo, decisao } : null,
    ofertaCta: cta.includes('08-jardim-vertical') ? '08-jardim-vertical' : null,
  };
}

export async function lerCanais(raiz: string): Promise<CanaisBrain> {
  const pasta = join(raiz, '02-projetos', 'CANAIS');
  const [piloto, documento, entradas] = await Promise.all([
    lerJardim(pasta), readFile(join(pasta, '_projeto.md'), 'utf8'), readdir(pasta, { withFileTypes: true }),
  ]);
  const { projetos } = cadastroBrain(documento);
  const catalogo = entradas.filter(e => e.isDirectory() && /^\d{2}-[a-z0-9-]+$/.test(e.name) && e.name !== jardimId)
    .map(e => {
      const projeto = projetos.find(item => item?.id === e.name);
      return { id: e.name, nome: texto(projeto?.nome) ?? e.name.slice(3).replaceAll('-', ' '),
        estado: texto(projeto?.estado), projetoId: texto(projeto?.linear_project_id) };
    }).sort((a, b) => a.id.localeCompare(b.id));
  return { piloto, catalogo };
}

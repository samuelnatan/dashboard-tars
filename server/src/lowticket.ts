import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LowTicket, Oferta } from '../../shared/contrato.js';
import { cadastroBrain, texto } from './cadastro-brain.js';

// Só os registros operacionais revisados. O ID de cadastro da 06 difere da pasta atual.
const versoes: Readonly<Record<string, string>> = {
  '04-remedios-da-colmeia': '04-remedios-da-colmeia/v3/STATUS.md',
  '06-canelas-glp1': '06-cozinha-da-caneta/v2/STATUS.md',
};

export async function lerLowTicket(raiz: string): Promise<LowTicket> {
  const pasta = join(raiz, '02-projetos', 'LOWTICKET');
  const documento = await readFile(join(pasta, '_projeto.md'), 'utf8');
  const cadastro = cadastroBrain(documento);
  if (!Array.isArray(cadastro.historico)) throw new Error('Histórico LowTicket inválido.');
  const ofertas: Oferta[] = await Promise.all(cadastro.projetos.map(async dados => {
    const id = texto(dados.id);
    const nome = texto(dados.nome);
    if (!id || !/^\d{2}-[a-z0-9-]+$/.test(id) || !nome) throw new Error('Oferta inválida.');
    const fonte = Object.hasOwn(versoes, id) ? versoes[id] : null;
    const status = fonte ? await readFile(join(pasta, fonte), 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    }) : '';
    // Retém apenas rótulo e estado dos gates. Colunas de evidência e decisões podem conter dados internos.
    const gates = status.split(/\r?\n/).flatMap(linha => {
      const [, rotulo, estado] = linha.split('|').map(celula => celula.trim());
      return linha.startsWith('|') && rotulo && /^G[0-9](?!\d)/.test(rotulo) && estado
        ? [{ rotulo, estado }] : [];
    });
    return { id, nome, estado: texto(dados.estado), proximoPasso: texto(dados.proximo_passo),
      versaoCadastro: texto(dados.versao_atual), projetoId: texto(dados.linear_project_id),
      versaoDocumentada: gates.length ? (fonte?.split('/')[1] ?? null) : null, gates };
  }));
  const historico = cadastro.historico.filter((id: unknown): id is string =>
    typeof id === 'string' && /^\d{2}-[a-z0-9-]+$/.test(id));
  return { ofertas, historico };
}

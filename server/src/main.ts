import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './banco.js';
import { Barramento } from './eventos.js';
import { Cache } from './fontes.js';
import { areas, coluna, monitorarLinear, type EstadoLinear } from './linear.js';
import { monitorarOrca, type EstadoOrca } from './orca.js';
import { filaDecisao } from './decisoes.js';
import { rotas, type EstadoPainel, type SaudeFonte } from '../../shared/contrato.js';

const desligado: SaudeFonte = { estado: 'desligado', aviso: 'Fonte indisponível.' };
const estado: EstadoPainel = {
  evento_id: 0, tarefas: [], areas: [], projetos: [], agents: [], decisoes: [],
  foco_ativo: null, foco_hoje_s: 0,
  saude: { linear: desligado, orca: desligado, brain: desligado },
};
const staticRoot = fileURLToPath(new URL('../../../web/dist', import.meta.url));
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const origin = 'http://127.0.0.1:4411';
const db = abrirBanco();
const eventos = new Barramento(db);
const linear = new Cache<EstadoLinear>(db, eventos, 'linear', { issues: [], projetos: [] });
const orca = new Cache<EstadoOrca>(db, eventos, 'orca', { agents: [], perguntas: [] });
function snapshot(): EstadoPainel {
  return {
    ...estado, areas, projetos: linear.valor.projetos, evento_id: eventos.cursor,
    agents: orca.valor.agents,
    decisoes: filaDecisao(linear.valor.issues, orca.valor),
    tarefas: linear.valor.issues.map(issue => ({
      ...issue, coluna_painel: coluna(issue),
      agent_ativo: orca.valor.agents.find(agent =>
        agent.estado === 'working' && [issue.id, issue.identificador].includes(agent.tarefa_id ?? '')) ?? null,
    })),
    saude: { ...estado.saude, linear: linear.saude, orca: orca.saude },
  };
}
const server = createServer(async (req, res) => {
  const json = (status: number, data: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    const { pathname: path, searchParams } = new URL(req.url ?? '/', origin);
    if (path.startsWith('/api/')) {
      if (req.method === 'POST' && (
        req.headers['x-painel'] !== '1' ||
        req.headers.origin !== origin && !(process.argv.includes('--dev') && req.headers.origin === 'http://127.0.0.1:5173') ||
        req.headers['content-type']?.split(';')[0] !== 'application/json'
      )) return json(403, { erro: 'Requisição de escrita recusada.' });
      if (req.method === 'GET' && path === rotas.saude) return json(200, snapshot().saude);
      if (req.method === 'GET' && path === rotas.estado) return json(200, snapshot());
      if (req.method === 'GET' && path === rotas.atividade) return json(200, eventos.recentes());
      if (req.method === 'GET' && path === rotas.eventos) {
        return eventos.conectar(res, Number(req.headers['last-event-id'] ?? searchParams.get('desde') ?? eventos.cursor));
      }
      return json(404, { erro: 'Rota indisponível.' });
    }
    const file = resolve(staticRoot, '.' + decodeURIComponent(path === '/' ? '/index.html' : path));
    if (!file.startsWith(staticRoot + sep) || !mime[extname(file)]) {
      return json(404, { erro: 'Arquivo indisponível.' });
    }
    const buffer = await readFile(file).catch(() => null);
    if (!buffer) return json(404, { erro: 'Arquivo indisponível.' });
    res.writeHead(200, { 'Content-Type': mime[extname(file)]! });
    res.end(buffer);
  } catch {
    json(400, { erro: 'Requisição inválida.' });
  }
});
server.listen(4411, '127.0.0.1', () => {
  monitorarLinear(linear);
  monitorarOrca(orca);
});

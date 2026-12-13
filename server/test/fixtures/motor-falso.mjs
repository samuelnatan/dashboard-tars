// Motor MORPH falso para os testes: processo real, HTTP em loopback, credencial lida de cache/credencial_local.json
// e projetos gravados em disco (sobrevivem a reinícios), como o motor importado.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const porta = Number(process.env.MOTOR_MORPH_PORTA);
const dados = process.env.MOTOR_MORPH_DADOS;
const etapas = ['roteiro', 'voz', 'tempos', 'direcao', 'midia', 'legenda', 'render_cenas', 'montagem', 'miniatura'];
const credencial = () => JSON.parse(readFileSync(join(dados, 'cache', 'credencial_local.json'), 'utf8')).pagina;
const pasta = id => join(dados, 'projetos', id);
const arquivo = id => join(pasta(id), 'projeto.json');
const ler = id => (existsSync(arquivo(id)) ? JSON.parse(readFileSync(arquivo(id), 'utf8')) : null);
const gravar = (id, p) => { mkdirSync(pasta(id), { recursive: true }); writeFileSync(arquivo(id), JSON.stringify(p)); };
const detalhe = (id, p) => ({
  nome: id, titulo: p.titulo, estado: etapas.every(e => p.etapas[e] === 'ok') ? 'pronto' : 'parado', etapa_atual: null,
  etapas: etapas.map(nome => ({ nome, ...(p.etapas[nome] ? { status: p.etapas[nome] } : {}) })), entrada: { formato: '16:9' },
});

const servidor = createServer((req, res) => {
  const json = (status, corpo) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  const host = (req.headers.host ?? '').toLowerCase();
  if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}`) return json(403, { erro: 'endereço não permitido' });
  if (req.headers['x-motor_morph-chave'] !== credencial()) return json(401, { erro: 'Pedido sem a credencial do MOTOR MORPH.' });
  let texto = '';
  req.on('data', pedaco => { texto += pedaco; });
  req.on('end', () => {
    const corpo = texto ? JSON.parse(texto) : {};
    const caminho = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean);
    if (req.method === 'GET' && caminho.join('/') === 'api/versao') return json(200, { inicio: 1, programa: 'falso' });
    if (req.method === 'GET' && caminho.join('/') === 'api/motion/estilos') return json(200, [{ id: 'documentario', nome: 'Documentário' }, { id: 'misterio', nome: 'Mistério' }]);
    if (req.method === 'GET' && caminho.join('/') === 'api/projetos') return json(200, existsSync(join(dados, 'projetos')) ? readdirSync(join(dados, 'projetos')) : []);
    if (req.method === 'POST' && caminho.join('/') === 'api/projetos') {
      const id = `p-${Date.now().toString(36)}`;
      gravar(id, { titulo: corpo.titulo, etapas: {} });
      return json(201, { nome: id });
    }
    if (req.method === 'POST' && caminho.join('/') === 'api/_cair') { json(200, { ok: true }); setTimeout(() => process.exit(1), 10); return; }
    if (caminho[0] === 'api' && caminho[1] === 'projetos' && caminho[2]) {
      const p = ler(caminho[2]);
      if (!p) return json(404, { erro: 'projeto inexistente' });
      if (req.method === 'GET' && !caminho[3]) return json(200, detalhe(caminho[2], p));
      if (req.method === 'POST' && caminho[3] === 'etapa') {
        p.rodadas = [...(p.rodadas ?? []), corpo.ate]; // contador de chamadas, para os testes de retomada
        for (const e of etapas) { p.etapas[e] = 'ok'; if (e === corpo.ate) break; }
        gravar(caminho[2], p);
        return json(200, { ok: true });
      }
      if (req.method === 'POST' && caminho[3] === 'cancelar') return json(200, { ok: false });
    }
    return json(404, { erro: 'rota inexistente' });
  });
});
servidor.listen(porta, '127.0.0.1');

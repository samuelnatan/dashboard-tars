import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../../http.js';
import { rotasBiblioteca } from '../../../../shared/morph-biblioteca.js';
import { BibliotecaErro, type BibliotecaCriativa } from './biblioteca.js';
import { Amostras, ErroAmostras } from './amostras.js';
import { estadosBiblioteca, tiposBiblioteca, type EntradaBiblioteca } from '../../../../shared/morph-biblioteca.js';

type Resposta = (status: number, dados: unknown) => void;

/** Rotas da Creative Library. O id tem `:`; vem codificado na URL. Devolve true quando tratou o pedido. */
export async function tratarBiblioteca(b: BibliotecaCriativa, a: Amostras, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta): Promise<boolean> {
  if (path !== rotasBiblioteca.base && !path.startsWith(rotasBiblioteca.base + '/')) return false;
  const p = path.slice(rotasBiblioteca.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const enriquecer = (e: EntradaBiblioteca) => {
    const render = a.situacao(e.id);
    const porRender = e.formato === 'pacote-motion';
    const funcionalPorRender = porRender && e.disponibilidade === 'disponivel' && render.funcional;
    return { ...e, ...(porRender ? {
      estado: funcionalPorRender ? 'funcional' as const : (e.estado === 'falhou' || e.estado === 'incompativel' ? e.estado : 'importado' as const),
      motivoEstado: funcionalPorRender ? 'Duas amostras reais recebidas, conferidas tecnicamente e aprovadas visualmente.' : (e.motivoEstado ?? 'Aguardando render e QA visual.'),
      evidencia: funcionalPorRender ? 'render' as const : e.evidencia,
      amostrasRender: render,
    } : {}) };
  };
  try {
    if (req.method === 'GET' && !p.length) {
      const f = Object.fromEntries(['tipo', 'estado', 'familia', 'formato', 'disponibilidade'].map(k => [k, busca.get(k) ?? undefined]));
      const { estado, ...antesDoRender } = f;
      const itens = b.listar(antesDoRender).map(enriquecer).filter(e => !estado || e.estado === estado);
      json(200, { itens }); return true;
    }
    if (req.method === 'GET' && p.length === 1 && p[0] === 'contagem') {
      const itens = b.listar().map(enriquecer);
      const porEstado = Object.fromEntries(estadosBiblioteca.map(s => [s, itens.filter(e => e.estado === s).length]));
      const porTipo = Object.fromEntries(tiposBiblioteca.map(t => [t, itens.filter(e => e.tipo === t).length]));
      json(200, { total: itens.length, porEstado, porTipo, indisponiveis: itens.filter(e => e.disponibilidade === 'indisponivel').length }); return true;
    }
    if (req.method === 'GET' && p.length === 1) { json(200, enriquecer(b.obter(p[0]!))); return true; }
    if (req.method === 'POST' && p.length === 1 && p[0] === 'amostras') {
      const corpo = await lerCorpo(req);
      if (!Array.isArray(corpo.estilos) || corpo.estilos.length < 1 || corpo.estilos.length > 18 || !corpo.estilos.every(x => typeof x === 'string')) {
        json(400, { erro: 'estilos deve conter entre 1 e 18 ids do catálogo.' }); return true;
      }
      json(202, { amostras: await a.gerar((corpo.estilos as string[]).map(id => b.obter(id))) }); return true;
    }
    if (req.method === 'POST' && p.length === 2 && p[0] === 'amostras' && p[1] === 'sincronizar') { json(200, a.sincronizar()); return true; }
    if (req.method === 'POST' && p.length === 2 && p[1] === 'visual') {
      const corpo = await lerCorpo(req);
      json(200, a.verificarVisual(b.obter(p[0]!).id, corpo.resultado, corpo.autor, corpo.observacao)); return true;
    }
    if (req.method === 'POST' && p.length === 2 && p[1] === 'estado') {
      const c = await lerCorpo(req);
      json(200, b.aplicarEstado(p[0]!, c.estado, c.detalhe, c.autor)); return true;
    }
  } catch (erro) {
    if (erro instanceof BibliotecaErro) { json(erro.status, { erro: erro.message }); return true; }
    if (erro instanceof ErroAmostras) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}

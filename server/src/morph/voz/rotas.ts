import type { IncomingMessage } from 'node:http';
import { rotasMorph, type ProvedorVozInfo } from '../../../../shared/morph.js';
import type { Morph } from '../index.js';
import { lerCorpo } from '../../http.js';
import { AjusteInvalido, AutorizacoesGasto, VozDosCanais, VozOficialAusente } from './canal.js';
import { LocucaoInvalida, importarLocucao } from './locucao.js';
import { GastoNaoAutorizado, ProvedorIndisponivel, type ProvedorVoz } from './provedores.js';
import { MotorIndisponivel, MotorRecusou } from '../porta.js';

export interface ServicosVoz {
  provedores: Map<string, ProvedorVoz>;
  canais: VozDosCanais;
  gasto: AutorizacoesGasto;
  pastaEntradaLocucao: string | null;
  morph: Pick<Morph, 'porta'>;
}

type Resposta = (status: number, dados: unknown) => void;

/** Rotas de voz. Devolve true quando tratou o pedido. Nenhuma rota registra autorização de gasto nem troca a voz oficial. */
export async function tratarVoz(s: ServicosVoz, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta): Promise<boolean> {
  if (!path.startsWith('/api/morph/voz')) return false;
  try {
    if (req.method === 'GET' && path === rotasMorph.vozProvedores) {
      const lista: ProvedorVozInfo[] = [...s.provedores.values()].map(p => ({
        id: p.id, nome: p.nome, configurado: p.configurado(), custo: p.custo,
        observacao: p.custo === 'pago' ? 'Listar vozes é leitura e não gasta; gerar áudio só com autorização de gasto registrada.' : 'Sem custo.',
      }));
      lista.push({ id: 'importada', nome: 'Locução importada', configurado: s.pastaEntradaLocucao !== null, custo: 'nenhum', observacao: 'A voz gravada do canal; o motor só normaliza.' });
      json(200, lista);
      return true;
    }
    if (req.method === 'GET' && path === rotasMorph.vozVozes) {
      const p = s.provedores.get(busca.get('provedor') ?? '');
      if (!p) { json(404, { erro: 'Provedor desconhecido.' }); return true; }
      if (!p.configurado()) { json(503, { erro: `${p.nome} sem chave configurada.`, codigo: 'sem_chave' }); return true; }
      json(200, await p.listarVozes({ ...(busca.get('idioma') ? { idioma: busca.get('idioma')! } : {}), ...(busca.get('busca') ? { busca: busca.get('busca')! } : {}) }));
      return true;
    }
    const canal = /^\/api\/morph\/voz\/canais\/([^/]+)(\/ajustes)?$/.exec(path);
    if (canal) {
      const nome = decodeURIComponent(canal[1]!);
      if (req.method === 'GET' && !canal[2]) {
        json(200, { canal: nome, oficial: s.canais.oficial(nome), ajustes: s.canais.ajustes(nome), historico: s.canais.historicoAjustes(nome) });
        return true;
      }
      if (req.method === 'POST' && canal[2]) {
        const corpo = await lerCorpo(req);
        json(201, s.canais.salvarAjustes(nome, corpo.valores, typeof corpo.nota === 'string' ? corpo.nota.slice(0, 200) : undefined));
        return true;
      }
    }
    if (req.method === 'POST' && path === rotasMorph.vozAmostra) {
      const corpo = await lerCorpo(req);
      const p = s.provedores.get(String(corpo.provedor ?? ''));
      const voz = String(corpo.voz ?? ''), texto = String(corpo.texto ?? '').trim();
      if (!p || !voz || !texto || texto.length > 400) { json(400, { erro: 'Informe provedor, voz e um texto de até 400 caracteres.' }); return true; }
      const autorizacao = p.custo === 'pago' ? s.gasto.reservar(p.id) : null;
      const amostra = await p.sintetizar(voz, texto, autorizacao);
      json(200, { formato: amostra.formato, base64: amostra.bytes.toString('base64'), simulada: amostra.simulada, provedor: amostra.provedor, voz: amostra.voz });
      return true;
    }
    if (req.method === 'POST' && path === rotasMorph.vozLocucao) {
      const corpo = await lerCorpo(req);
      if (!s.pastaEntradaLocucao) { json(503, { erro: 'Pasta de entrada de locuções não configurada (MORPH_LOCUCOES).' }); return true; }
      json(201, await importarLocucao(s.morph.porta, s.pastaEntradaLocucao, String(corpo.projeto ?? ''), String(corpo.arquivo ?? '')));
      return true;
    }
    json(404, { erro: 'Rota de voz inexistente.' });
    return true;
  } catch (e) {
    if (e instanceof GastoNaoAutorizado) json(409, { erro: e.message, codigo: e.codigo });
    else if (e instanceof ProvedorIndisponivel) json(502, { erro: e.message, codigo: e.codigo });
    else if (e instanceof VozOficialAusente) json(409, { erro: e.message, codigo: e.codigo });
    else if (e instanceof AjusteInvalido || e instanceof LocucaoInvalida) json(400, { erro: e.message });
    else if (e instanceof MotorIndisponivel) json(503, { erro: e.message });
    else if (e instanceof MotorRecusou) json(e.status === 404 ? 404 : 502, { erro: e.message });
    else if (e instanceof SyntaxError) json(400, { erro: 'JSON inválido.' });
    else throw e;
    return true;
  }
}


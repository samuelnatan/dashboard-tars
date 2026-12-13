import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FolderInput, Play, RefreshCw, ShieldCheck, Volume2 } from 'lucide-react';
import {
  rotasMorph,
  type AjustesVoz,
  type AjustesVozVersao,
  type ProvedorVozId,
  type ProvedorVozInfo,
  type VozConta,
  type VozOficial,
} from '../../../shared/morph';
import '../estilos/morph-voz.css';

type ProvedorCatalogo = 'fish' | 'google';

interface CanalDescoberto {
  id: string;
  nome: string;
  pasta: string;
}

interface RespostaVozCanal {
  canal: string;
  oficial: VozOficial | null;
  ajustes: AjustesVozVersao | null;
  historico: AjustesVozVersao[];
}

interface RespostaAmostra {
  formato: 'wav' | 'mp3';
  base64: string;
  simulada: boolean;
  provedor: ProvedorVozId;
  voz: string;
}

interface AmostraPronta {
  url: string;
  revogar: boolean;
  bytes: number;
  formato: 'wav' | 'mp3';
  simulada: boolean;
  provedor: ProvedorVozId;
  voz: string;
}

interface ResultadoLocucao {
  arquivo: string;
  bytes: number;
  sha256: string;
}

class ErroVozApi extends Error {
  readonly status: number;
  readonly codigo?: string;

  constructor(status: number, mensagem: string, codigo?: string) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

const TEXTO_AMOSTRA_PADRAO = 'Olá, teste curto de narração no MORPH Studio.';
const LIMITE_AMOSTRA = 400;
const CANAL_VALIDO = /^[A-Za-z0-9][\w.-]{0,63}$/;

const rotuloPausas: Record<AjustesVoz['pausas'], string> = {
  curtas: 'Curtas',
  padrao: 'Padrão',
  longas: 'Longas',
};

function nomeProvedor(id: ProvedorVozId, original?: string): string {
  if (id === 'fish') return 'Fish Audio';
  if (id === 'google') return 'Google Text-to-Speech';
  if (id === 'importada') return 'Locução importada';
  return original ?? id;
}

async function pedirJson<T>(url: string, opcoes?: RequestInit): Promise<T> {
  const resposta = await fetch(url, {
    ...opcoes,
    headers: {
      Accept: 'application/json',
      ...(opcoes?.headers ?? {}),
    },
  });
  let corpo: unknown = null;
  try {
    corpo = await resposta.json();
  } catch {
    /* resposta sem corpo JSON */
  }
  if (!resposta.ok) {
    const erro = corpo && typeof corpo === 'object' ? (corpo as { erro?: string; codigo?: string }) : {};
    throw new ErroVozApi(resposta.status, erro.erro ?? `Erro ${resposta.status}`, erro.codigo);
  }
  return corpo as T;
}

function enviarJson<T>(url: string, dados: unknown): Promise<T> {
  return pedirJson<T>(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Painel': '1',
    },
    body: JSON.stringify(dados),
  });
}

function criarAudioDeBase64(base64: string, formato: 'wav' | 'mp3'): { url: string; bytes: number; revogar: boolean } {
  const mime = formato === 'wav' ? 'audio/wav' : 'audio/mpeg';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([bytes], { type: mime });
    return { url: URL.createObjectURL(blob), bytes: bytes.byteLength, revogar: true };
  }
  return { url: `data:${mime};base64,${base64}`, bytes: bytes.byteLength, revogar: false };
}

function formatarDataCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function MorphVoz() {
  const idBase = useId();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRevogarRef = useRef<string | null>(null);

  const [provedores, setProvedores] = useState<ProvedorVozInfo[]>([]);
  const [carregandoConexao, setCarregandoConexao] = useState(true);
  const [erroConexao, setErroConexao] = useState<string | null>(null);

  const [provedorAtivo, setProvedorAtivo] = useState<ProvedorCatalogo>('fish');
  const [buscaVoz, setBuscaVoz] = useState('');
  const [idiomaFiltro, setIdiomaFiltro] = useState('');
  const [vozes, setVozes] = useState<VozConta[]>([]);
  const [carregandoVozes, setCarregandoVozes] = useState(false);
  const [catalogoConsultado, setCatalogoConsultado] = useState(false);
  const [erroVozes, setErroVozes] = useState<{ mensagem: string; codigo?: string } | null>(null);

  const [vozId, setVozId] = useState('');
  const [textoAmostra, setTextoAmostra] = useState(TEXTO_AMOSTRA_PADRAO);
  const [gerandoAmostra, setGerandoAmostra] = useState(false);
  const [erroAmostra, setErroAmostra] = useState<{ mensagem: string; codigo?: string } | null>(null);
  const [amostra, setAmostra] = useState<AmostraPronta | null>(null);

  const [canaisDescobertos, setCanaisDescobertos] = useState<CanalDescoberto[]>([]);
  const [canalEntrada, setCanalEntrada] = useState('');
  const [estadoCanal, setEstadoCanal] = useState<RespostaVozCanal | null>(null);
  const [carregandoCanal, setCarregandoCanal] = useState(false);
  const [erroCanal, setErroCanal] = useState<string | null>(null);

  const [velocidade, setVelocidade] = useState('1');
  const [pausas, setPausas] = useState<AjustesVoz['pausas']>('padrao');
  const [idiomaCanal, setIdiomaCanal] = useState('pt-BR');
  const [notaAjuste, setNotaAjuste] = useState('');
  const [salvandoAjustes, setSalvandoAjustes] = useState(false);
  const [avisoAjustes, setAvisoAjustes] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const [projetoLocucao, setProjetoLocucao] = useState('');
  const [arquivoLocucao, setArquivoLocucao] = useState('');
  const [importandoLocucao, setImportandoLocucao] = useState(false);
  const [resultadoLocucao, setResultadoLocucao] = useState<ResultadoLocucao | null>(null);
  const [erroLocucao, setErroLocucao] = useState<string | null>(null);

  const limparUrlAudio = useCallback(() => {
    if (urlRevogarRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(urlRevogarRef.current);
    }
    urlRevogarRef.current = null;
  }, []);

  useEffect(() => () => limparUrlAudio(), [limparUrlAudio]);

  // Reproduz após o <audio> existir no DOM (o elemento só monta depois do setAmostra).
  useEffect(() => {
    const el = audioRef.current;
    if (amostra && el && typeof el.play === 'function') {
      void Promise.resolve(el.play()).catch(() => undefined);
    }
  }, [amostra]);

  const consultarVozes = useCallback(async (alvo: ProvedorCatalogo, filtroBusca: string, filtroIdioma: string) => {
    setCarregandoVozes(true);
    setErroVozes(null);
    setCatalogoConsultado(true);
    try {
      const qs = new URLSearchParams({ provedor: alvo });
      if (filtroBusca.trim()) qs.set('busca', filtroBusca.trim());
      if (filtroIdioma.trim()) qs.set('idioma', filtroIdioma.trim());
      const lista = await pedirJson<VozConta[]>(`${rotasMorph.vozVozes}?${qs.toString()}`);
      setVozes(lista);
      const primeira = lista[0];
      if (primeira) {
        setVozId((atual) => atual || primeira.id);
      }
    } catch (e) {
      setVozes([]);
      if (e instanceof ErroVozApi) {
        setErroVozes({ mensagem: e.message, codigo: e.codigo });
      } else {
        setErroVozes({ mensagem: 'Não foi possível listar as vozes do provedor.' });
      }
    } finally {
      setCarregandoVozes(false);
    }
  }, []);

  const carregarCanal = useCallback(async (identificador: string) => {
    const limpo = identificador.trim();
    if (!limpo) return;
    if (!CANAL_VALIDO.test(limpo)) {
      setErroCanal('Identificador de canal inválido (use letras, números, ponto, hífen ou sublinhado).');
      return;
    }
    setCarregandoCanal(true);
    setErroCanal(null);
    setAvisoAjustes(null);
    try {
      const dados = await pedirJson<RespostaVozCanal>(rotasMorph.vozCanal(limpo));
      setEstadoCanal(dados);
      setCanalEntrada(dados.canal);
      const vigentes = dados.ajustes?.valores;
      setVelocidade(String(vigentes?.velocidade ?? 1));
      setPausas(vigentes?.pausas ?? 'padrao');
      setIdiomaCanal(vigentes?.idioma ?? 'pt-BR');
    } catch (e) {
      setEstadoCanal(null);
      setErroCanal(e instanceof Error ? e.message : 'Não foi possível carregar a configuração de voz do canal.');
    } finally {
      setCarregandoCanal(false);
    }
  }, []);

  const carregarConexaoInicial = useCallback(async () => {
    setCarregandoConexao(true);
    setErroConexao(null);
    try {
      const [listaProvedores, canaisResp] = await Promise.all([
        pedirJson<ProvedorVozInfo[]>(rotasMorph.vozProvedores),
        pedirJson<{ canais?: CanalDescoberto[] }>('/api/morph/arquivos/canais').catch(() => ({ canais: [] as CanalDescoberto[] })),
      ]);
      setProvedores(listaProvedores);
      const encontrados = Array.isArray(canaisResp.canais) ? canaisResp.canais : [];
      setCanaisDescobertos(encontrados);

      const fish = listaProvedores.find((p) => p.id === 'fish');
      if (fish?.configurado) {
        void consultarVozes('fish', '', '');
      }

      const primeiroCanal = encontrados[0];
      if (primeiroCanal) {
        const chave = CANAL_VALIDO.test(primeiroCanal.pasta) ? primeiroCanal.pasta : primeiroCanal.id;
        if (CANAL_VALIDO.test(chave)) {
          void carregarCanal(chave);
        }
      }
    } catch (e) {
      setErroConexao(e instanceof Error ? e.message : 'Servidor de voz indisponível.');
    } finally {
      setCarregandoConexao(false);
    }
  }, [carregarCanal, consultarVozes]);

  useEffect(() => {
    let ativo = true;
    void Promise.resolve().then(() => {
      if (ativo) void carregarConexaoInicial();
    });
    return () => {
      ativo = false;
    };
  }, [carregarConexaoInicial]);

  const infoProvedorAtivo = provedores.find((p) => p.id === provedorAtivo);
  const infoImportada = provedores.find((p) => p.id === 'importada');

  function trocarProvedorCatalogo(novo: ProvedorCatalogo) {
    if (novo === provedorAtivo) return;
    setProvedorAtivo(novo);
    setVozes([]);
    setErroVozes(null);
    setCatalogoConsultado(false);
    // Google permanece integrado sob demanda: nunca dispara chamada automática ao alternar aba.
    if (novo === 'fish' && provedores.find((p) => p.id === 'fish')?.configurado) {
      void consultarVozes('fish', buscaVoz, idiomaFiltro);
    }
  }

  async function gerarAmostra(vozEscolhida?: string) {
    const alvoVoz = (vozEscolhida ?? vozId).trim();
    const textoLimpo = textoAmostra.trim();
    if (!alvoVoz || !textoLimpo || textoLimpo.length > LIMITE_AMOSTRA) return;
    if (vozEscolhida) setVozId(vozEscolhida);

    setGerandoAmostra(true);
    setErroAmostra(null);
    try {
      const resp = await enviarJson<RespostaAmostra>(rotasMorph.vozAmostra, {
        provedor: provedorAtivo,
        voz: alvoVoz,
        texto: textoLimpo,
      });
      limparUrlAudio();
      const criado = criarAudioDeBase64(resp.base64, resp.formato);
      if (criado.revogar) urlRevogarRef.current = criado.url;
      setAmostra({
        url: criado.url,
        revogar: criado.revogar,
        bytes: criado.bytes,
        formato: resp.formato,
        simulada: resp.simulada,
        provedor: resp.provedor,
        voz: resp.voz,
      });
    } catch (e) {
      if (e instanceof ErroVozApi) {
        setErroAmostra({ mensagem: e.message, codigo: e.codigo });
      } else {
        setErroAmostra({ mensagem: 'Falha ao sintetizar a amostra de voz.' });
      }
    } finally {
      setGerandoAmostra(false);
    }
  }

  function usarVozOficialNaAmostra(oficial: VozOficial) {
    if (oficial.provedor === 'fish' || oficial.provedor === 'google') {
      setProvedorAtivo(oficial.provedor);
    }
    setVozId(oficial.id);
    setErroAmostra(null);
  }

  async function salvarAjustesDoCanal(e: React.FormEvent) {
    e.preventDefault();
    if (!estadoCanal) return;
    const velNumero = Number(velocidade);
    if (!Number.isFinite(velNumero) || velNumero < 0.7 || velNumero > 1.3) {
      setAvisoAjustes({ tipo: 'erro', texto: 'A velocidade deve ficar entre 0,70 e 1,30.' });
      return;
    }
    setSalvandoAjustes(true);
    setAvisoAjustes(null);
    try {
      const gravado = await enviarJson<AjustesVozVersao>(rotasMorph.vozCanalAjustes(estadoCanal.canal), {
        valores: {
          velocidade: Number(velNumero.toFixed(2)),
          pausas,
          idioma: idiomaCanal.trim(),
        },
        ...(notaAjuste.trim() ? { nota: notaAjuste.trim() } : {}),
      });
      setEstadoCanal((atual) => (atual
        ? {
            ...atual,
            ajustes: gravado,
            historico: [gravado, ...atual.historico.filter((h) => h.versao !== gravado.versao)],
          }
        : atual));
      setNotaAjuste('');
      setAvisoAjustes({
        tipo: 'ok',
        texto: `Versão v${gravado.versao} gravada para ${estadoCanal.canal}. A voz oficial não foi alterada.`,
      });
    } catch (err) {
      setAvisoAjustes({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível salvar os ajustes do canal.',
      });
    } finally {
      setSalvandoAjustes(false);
    }
  }

  async function submeterLocucao(e: React.FormEvent) {
    e.preventDefault();
    if (!projetoLocucao.trim() || !arquivoLocucao.trim()) return;
    setImportandoLocucao(true);
    setErroLocucao(null);
    setResultadoLocucao(null);
    try {
      const r = await enviarJson<ResultadoLocucao>(rotasMorph.vozLocucao, {
        projeto: projetoLocucao.trim(),
        arquivo: arquivoLocucao.trim(),
      });
      setResultadoLocucao(r);
    } catch (err) {
      setErroLocucao(err instanceof Error ? err.message : 'Não foi possível importar a locução.');
    } finally {
      setImportandoLocucao(false);
    }
  }

  const vozSelecionadaInfo = vozes.find((v) => v.id === vozId);

  return (
    <div className="morph-voz">
      {/* 1. Estado da conexão com os provedores */}
      <section className="bloco morph-voz-cartao" aria-labelledby={`${idBase}-conexao`}>
        <div className="morph-voz-topo-acoes">
          <div>
            <h2 id={`${idBase}-conexao`}>Conexão e provedores de voz</h2>
            <p className="morph-voz-regra">
              Fish Audio, Google Text-to-Speech e locução importada. Chaves permanecem no servidor (nunca expostas) e
              nenhuma chamada paga ocorre sem autorização de gasto registrada.
            </p>
          </div>
          <button
            type="button"
            className="botao botao-secundario botao-pequeno"
            onClick={() => void carregarConexaoInicial()}
            disabled={carregandoConexao}
          >
            <RefreshCw size={15} aria-hidden />
            {carregandoConexao ? 'Verificando…' : 'Atualizar estado'}
          </button>
        </div>

        {erroConexao ? (
          <div className="morph-voz-aviso" data-tom="erro" role="alert">
            <AlertTriangle size={18} aria-hidden />
            <div>
              <strong>API de voz indisponível.</strong> {erroConexao}
            </div>
          </div>
        ) : (
          <ul className="morph-voz-provedores" aria-label="Estado dos provedores de voz">
            {provedores.map((p) => {
              const titulo = nomeProvedor(p.id, p.nome);
              const modoTeste = p.nome === 'Provedor de teste';
              const textoEstado = p.configurado
                ? 'Configurado'
                : p.id === 'importada'
                  ? 'Pasta não configurada'
                  : 'Sem chave';
              return (
                <li
                  key={p.id}
                  className="morph-voz-provedor"
                  data-provedor={p.id}
                  data-destaque={p.id === 'fish' ? 'true' : undefined}
                >
                  <div className="morph-voz-provedor-cabecalho">
                    <span className="morph-voz-provedor-titulo">
                      <Volume2 size={16} aria-hidden />
                      {titulo}
                    </span>
                    <span className="morph-voz-selo" data-estado={p.configurado ? 'ok' : 'pendente'}>
                      {p.configurado ? <CheckCircle2 size={13} aria-hidden /> : <AlertTriangle size={13} aria-hidden />}
                      {textoEstado}
                    </span>
                  </div>
                  <div className="morph-voz-provedor-meta">
                    <span className="morph-voz-selo">
                      {p.custo === 'pago' ? 'Pago · exige autorização' : 'Sem custo'}
                    </span>
                    {modoTeste && <span className="morph-voz-selo">Modo de teste local</span>}
                  </div>
                  <p className="morph-voz-provedor-obs">{p.observacao}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="morph-voz-grade">
        {/* Coluna esquerda: Catálogo Fish (+ suporte Google sob demanda) e Amostra audível */}
        <div className="morph-voz-coluna">
          <section className="bloco morph-voz-cartao" aria-labelledby={`${idBase}-catalogo`}>
            <div className="bloco-cabecalho">
              <h2 id={`${idBase}-catalogo`}>Catálogo de vozes e amostra</h2>
              <span className="bloco-sub">Ouça antes de escolher · sem clonagem</span>
            </div>

            <div className="morph-voz-abas" role="group" aria-label="Provedor para consulta e amostra">
              <button
                type="button"
                className="morph-voz-aba"
                aria-pressed={provedorAtivo === 'fish'}
                onClick={() => trocarProvedorCatalogo('fish')}
              >
                Fish Audio (principal)
              </button>
              <button
                type="button"
                className="morph-voz-aba"
                aria-pressed={provedorAtivo === 'google'}
                onClick={() => trocarProvedorCatalogo('google')}
              >
                Google TTS (integrado)
              </button>
            </div>

            {provedorAtivo === 'google' && !catalogoConsultado && (
              <div className="morph-voz-aviso" role="status">
                <ShieldCheck size={18} aria-hidden />
                <div>
                  <strong>Google Text-to-Speech permanece integrado sem chamadas automáticas.</strong> Use o filtro
                  abaixo apenas se desejar consultar manualmente o catálogo do provedor.
                </div>
              </div>
            )}

            {infoProvedorAtivo && !infoProvedorAtivo.configurado && (
              <div className="morph-voz-aviso" data-tom="alerta" role="status">
                <AlertTriangle size={18} aria-hidden />
                <div>
                  <strong>{nomeProvedor(provedorAtivo, infoProvedorAtivo.nome)} sem credencial configurada.</strong>{' '}
                  Configure{' '}
                  <code>{provedorAtivo === 'fish' ? 'FISH_AUDIO_API_KEY' : 'GOOGLE_TTS_API_KEY'}</code> no servidor
                  para listar vozes reais e gerar amostras autorizadas.
                </div>
              </div>
            )}

            <form
              className="morph-voz-filtros"
              onSubmit={(e) => {
                e.preventDefault();
                void consultarVozes(provedorAtivo, buscaVoz, idiomaFiltro);
              }}
            >
              <div className="morph-voz-campo">
                <label htmlFor={`${idBase}-busca`}>Buscar título</label>
                <input
                  id={`${idBase}-busca`}
                  type="text"
                  value={buscaVoz}
                  onChange={(e) => setBuscaVoz(e.target.value)}
                  placeholder={provedorAtivo === 'fish' ? 'ex.: Patrick Jane' : 'Opcional'}
                  disabled={provedorAtivo === 'google'}
                />
              </div>
              <div className="morph-voz-campo">
                <label htmlFor={`${idBase}-idioma-filtro`}>Idioma</label>
                <input
                  id={`${idBase}-idioma-filtro`}
                  type="text"
                  value={idiomaFiltro}
                  onChange={(e) => setIdiomaFiltro(e.target.value)}
                  placeholder="ex.: pt ou pt-BR"
                />
              </div>
              <button
                type="submit"
                className="botao botao-secundario"
                disabled={carregandoVozes || Boolean(infoProvedorAtivo && !infoProvedorAtivo.configurado)}
              >
                {carregandoVozes ? 'Listando…' : 'Listar vozes'}
              </button>
            </form>

            {erroVozes && (
              <div className="morph-voz-aviso" data-tom="erro" role="alert">
                <AlertTriangle size={18} aria-hidden />
                <div>
                  {erroVozes.mensagem}
                  {erroVozes.codigo ? ` (${erroVozes.codigo})` : ''}
                </div>
              </div>
            )}

            {vozes.length > 0 ? (
              <ul className="morph-voz-lista" aria-label={`Vozes disponíveis em ${nomeProvedor(provedorAtivo)}`}>
                {vozes.map((v) => {
                  const selecionada = v.id === vozId;
                  return (
                    <li key={v.id} className="morph-voz-item" data-selecionada={selecionada ? 'true' : undefined}>
                      <div className="morph-voz-item-info">
                        <div className="morph-voz-item-titulo">
                          <strong>{v.nome}</strong>
                          {v.idioma && <span className="morph-voz-selo">{v.idioma}</span>}
                        </div>
                        <span className="morph-voz-codigo">{v.id}</span>
                      </div>
                      <div className="morph-voz-provedor-meta">
                        <button
                          type="button"
                          className="botao botao-secundario botao-pequeno"
                          aria-pressed={selecionada}
                          onClick={() => setVozId(v.id)}
                        >
                          {selecionada ? 'Selecionada' : 'Selecionar'}
                        </button>
                        <button
                          type="button"
                          className="botao botao-primario botao-pequeno"
                          disabled={gerandoAmostra || !textoAmostra.trim()}
                          onClick={() => void gerarAmostra(v.id)}
                        >
                          <Play size={14} aria-hidden />
                          Ouvir
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              catalogoConsultado &&
              !carregandoVozes &&
              !erroVozes && <p className="vazio">Nenhuma voz encontrada para os filtros informados.</p>
            )}

            <hr style={{ border: 0, borderTop: '1px solid var(--borda)', width: '100%', margin: 0 }} />

            <div className="morph-voz-campo">
              <label htmlFor={`${idBase}-voz-id`}>
                {provedorAtivo === 'fish' ? 'Voz selecionada (reference_id existente)' : 'Voz selecionada'}
              </label>
              <input
                id={`${idBase}-voz-id`}
                type="text"
                value={vozId}
                onChange={(e) => setVozId(e.target.value)}
                placeholder={
                  provedorAtivo === 'fish'
                    ? 'Selecione na lista ou informe um reference_id existente'
                    : 'ex.: pt-BR-Standard-A'
                }
              />
              <span className="morph-voz-ajuda">
                {vozSelecionadaInfo
                  ? `Selecionada do catálogo: ${vozSelecionadaInfo.nome}. `
                  : ''}
                Avaliar ou ouvir uma voz aqui nunca troca a voz oficial de um canal nem envia amostra para clonagem.
              </span>
            </div>

            <div className="morph-voz-campo">
              <label htmlFor={`${idBase}-texto-amostra`}>Texto curto da amostra (até 400 caracteres)</label>
              <textarea
                id={`${idBase}-texto-amostra`}
                maxLength={LIMITE_AMOSTRA}
                rows={3}
                value={textoAmostra}
                onChange={(e) => setTextoAmostra(e.target.value)}
              />
              <div className="morph-voz-acoes-linha">
                <span className="morph-voz-ajuda">
                  {textoAmostra.trim().length} / {LIMITE_AMOSTRA} caracteres · prefira frases curtas (até ~5 s)
                </span>
                <button
                  type="button"
                  className="botao botao-primario"
                  disabled={
                    gerandoAmostra ||
                    !vozId.trim() ||
                    !textoAmostra.trim() ||
                    textoAmostra.trim().length > LIMITE_AMOSTRA
                  }
                  onClick={() => void gerarAmostra()}
                >
                  <Play size={16} aria-hidden />
                  {gerandoAmostra ? 'Gerando amostra…' : 'Gerar e reproduzir amostra'}
                </button>
              </div>
            </div>

            {erroAmostra && (
              <div
                className="morph-voz-aviso"
                data-tom={erroAmostra.codigo === 'gasto_pendente' ? 'alerta' : 'erro'}
                role="alert"
              >
                <AlertTriangle size={18} aria-hidden />
                <div>
                  <strong>
                    {erroAmostra.codigo === 'gasto_pendente'
                      ? 'Autorização de gasto pendente: '
                      : 'Amostra não gerada: '}
                  </strong>
                  {erroAmostra.mensagem}
                </div>
              </div>
            )}

            {amostra && (
              <div className="morph-voz-player" role="region" aria-label="Amostra gerada">
                <div className="morph-voz-acoes-linha">
                  <strong>Amostra pronta para reprodução</strong>
                  <span className="morph-voz-selo" data-estado="ok">
                    {amostra.simulada ? 'Simulada (sem custo)' : 'Áudio do provedor'}
                  </span>
                </div>
                <audio ref={audioRef} controls src={amostra.url} aria-label="Reprodutor da amostra de voz" />
                <div className="morph-voz-chips">
                  <span>Provedor: {nomeProvedor(amostra.provedor)}</span>
                  <span>·</span>
                  <span>Voz: {amostra.voz}</span>
                  <span>·</span>
                  <span>Formato: {amostra.formato.toUpperCase()}</span>
                  <span>·</span>
                  <span>{(amostra.bytes / 1024).toFixed(1)} KB</span>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Coluna direita: Configuração por canal (sem troca automática da voz oficial) + Locução importada */}
        <div className="morph-voz-coluna">
          <section className="bloco morph-voz-cartao" aria-labelledby={`${idBase}-canal`}>
            <div className="bloco-cabecalho">
              <h2 id={`${idBase}-canal`}>Configuração por canal</h2>
              <span className="bloco-sub">Ajustes versionados · voz oficial protegida</span>
            </div>

            {canaisDescobertos.length > 0 && (
              <div className="morph-voz-canais-atalhos" role="group" aria-label="Canais encontrados no TARS-BRAIN">
                {canaisDescobertos.map((c) => {
                  const chave = CANAL_VALIDO.test(c.pasta) ? c.pasta : c.id;
                  const ativo = estadoCanal?.canal === chave;
                  return (
                    <button
                      key={`${c.id}:${c.pasta}`}
                      type="button"
                      className="botao botao-secundario botao-pequeno"
                      aria-pressed={ativo}
                      onClick={() => void carregarCanal(chave)}
                    >
                      {c.nome}
                    </button>
                  );
                })}
              </div>
            )}

            <form
              className="morph-voz-canal-busca"
              onSubmit={(e) => {
                e.preventDefault();
                void carregarCanal(canalEntrada);
              }}
            >
              <div className="morph-voz-campo">
                <label htmlFor={`${idBase}-canal-id`}>Identificador do canal</label>
                <input
                  id={`${idBase}-canal-id`}
                  type="text"
                  value={canalEntrada}
                  onChange={(e) => setCanalEntrada(e.target.value)}
                  placeholder="ex.: 02-beth ou 04-jardim-vertical-em-casa"
                />
              </div>
              <button
                type="submit"
                className="botao botao-secundario"
                disabled={carregandoCanal || !canalEntrada.trim()}
              >
                {carregandoCanal ? 'Carregando…' : 'Carregar canal'}
              </button>
            </form>

            {erroCanal && (
              <div className="morph-voz-aviso" data-tom="erro" role="alert">
                <AlertTriangle size={18} aria-hidden />
                <div>{erroCanal}</div>
              </div>
            )}

            {estadoCanal ? (
              <>
                <div className="morph-voz-oficial">
                  <div className="morph-voz-oficial-topo">
                    <strong>Voz oficial · {estadoCanal.canal}</strong>
                    {estadoCanal.oficial ? (
                      <span className="morph-voz-selo" data-estado="ok">
                        <ShieldCheck size={13} aria-hidden />
                        {estadoCanal.oficial.origem === 'brain' ? 'Origem: TARS-BRAIN' : 'Origem: registrada'}
                      </span>
                    ) : (
                      <span className="morph-voz-selo" data-estado="pendente">
                        Não registrada
                      </span>
                    )}
                  </div>

                  {estadoCanal.oficial ? (
                    <>
                      <p>
                        <strong>{estadoCanal.oficial.nome ?? estadoCanal.oficial.id}</strong> ·{' '}
                        {nomeProvedor(estadoCanal.oficial.provedor)}
                      </p>
                      <span className="morph-voz-codigo">{estadoCanal.oficial.id}</span>
                      {(estadoCanal.oficial.provedor === 'fish' || estadoCanal.oficial.provedor === 'google') && (
                        <div>
                          <button
                            type="button"
                            className="botao botao-secundario botao-pequeno"
                            onClick={() => usarVozOficialNaAmostra(estadoCanal.oficial!)}
                          >
                            Carregar voz oficial no painel de amostra
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="morph-voz-ajuda">
                      Este canal ainda não possui voz oficial registrada. A esteira recusa narrar com outra voz em
                      substituição automática.
                    </p>
                  )}

                  <p className="morph-voz-ajuda">
                    Proteção ativa: a voz oficial nunca é trocada automaticamente por falhas de provedor, seleção de
                    amostra ou gravação de ajustes.
                  </p>
                </div>

                <form className="morph-voz-cartao" onSubmit={(e) => void salvarAjustesDoCanal(e)}>
                  <div className="morph-voz-acoes-linha">
                    <strong>Ajustes de narração do canal</strong>
                    <span className="morph-voz-selo">
                      {estadoCanal.ajustes ? `Vigente: v${estadoCanal.ajustes.versao}` : 'Padrão inicial (1,00x · pt-BR)'}
                    </span>
                  </div>

                  <div className="morph-voz-ajustes-grade">
                    <div className="morph-voz-campo">
                      <label htmlFor={`${idBase}-velocidade`}>Velocidade (0,7 a 1,3)</label>
                      <input
                        id={`${idBase}-velocidade`}
                        type="number"
                        min={0.7}
                        max={1.3}
                        step={0.05}
                        value={velocidade}
                        onChange={(e) => setVelocidade(e.target.value)}
                      />
                    </div>
                    <div className="morph-voz-campo">
                      <label htmlFor={`${idBase}-pausas`}>Pausas</label>
                      <select
                        id={`${idBase}-pausas`}
                        value={pausas}
                        onChange={(e) => setPausas(e.target.value as AjustesVoz['pausas'])}
                      >
                        <option value="curtas">Curtas</option>
                        <option value="padrao">Padrão</option>
                        <option value="longas">Longas</option>
                      </select>
                    </div>
                    <div className="morph-voz-campo">
                      <label htmlFor={`${idBase}-idioma-canal`}>Idioma</label>
                      <input
                        id={`${idBase}-idioma-canal`}
                        type="text"
                        value={idiomaCanal}
                        onChange={(e) => setIdiomaCanal(e.target.value)}
                        placeholder="pt-BR"
                      />
                    </div>
                  </div>

                  <div className="morph-voz-campo">
                    <label htmlFor={`${idBase}-nota`}>Nota da versão (opcional, até 200 caracteres)</label>
                    <input
                      id={`${idBase}-nota`}
                      type="text"
                      maxLength={200}
                      value={notaAjuste}
                      onChange={(e) => setNotaAjuste(e.target.value)}
                      placeholder="ex.: cadência levemente mais pausada para tutorial"
                    />
                  </div>

                  <div className="morph-voz-acoes-linha">
                    <span className="morph-voz-ajuda">Cada gravação cria uma nova versão imutável no histórico.</span>
                    <button
                      type="submit"
                      className="botao botao-primario"
                      disabled={salvandoAjustes || !idiomaCanal.trim()}
                    >
                      {salvandoAjustes ? 'Gravando…' : 'Gravar versão de ajustes'}
                    </button>
                  </div>
                </form>

                {avisoAjustes && (
                  <div
                    className="morph-voz-aviso"
                    data-tom={avisoAjustes.tipo === 'ok' ? 'ok' : 'erro'}
                    role={avisoAjustes.tipo === 'erro' ? 'alert' : 'status'}
                  >
                    {avisoAjustes.tipo === 'ok' ? (
                      <CheckCircle2 size={18} aria-hidden />
                    ) : (
                      <AlertTriangle size={18} aria-hidden />
                    )}
                    <div>{avisoAjustes.texto}</div>
                  </div>
                )}

                {estadoCanal.historico.length > 0 && (
                  <div className="morph-voz-campo">
                    <span className="morph-voz-rotulo">Histórico de versões ({estadoCanal.historico.length})</span>
                    <ul className="morph-voz-historico" aria-label="Histórico de versões de ajustes do canal">
                      {estadoCanal.historico.map((h) => (
                        <li key={h.versao} className="morph-voz-historico-item">
                          <div className="morph-voz-historico-meta">
                            <span>
                              <strong>v{h.versao}</strong> · {h.valores.velocidade.toFixed(2)}x · pausas{' '}
                              {rotuloPausas[h.valores.pausas].toLowerCase()} · {h.valores.idioma}
                            </span>
                            <span className="morph-voz-ajuda">
                              {formatarDataCurta(h.criadoEm)}
                              {h.nota ? ` · “${h.nota}”` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="botao botao-fantasma botao-pequeno"
                            onClick={() => {
                              setVelocidade(String(h.valores.velocidade));
                              setPausas(h.valores.pausas);
                              setIdiomaCanal(h.valores.idioma);
                            }}
                          >
                            Usar no formulário
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              !carregandoCanal && (
                <p className="vazio">
                  Informe ou selecione um canal para consultar a voz oficial e editar ajustes versionados de narração.
                </p>
              )
            )}
          </section>

          {/* Locução gravada importada */}
          <section className="bloco morph-voz-cartao" aria-labelledby={`${idBase}-locucao`}>
            <div className="bloco-cabecalho">
              <h2 id={`${idBase}-locucao`}>Locução importada</h2>
              <span className="bloco-sub">Sem custo · normalização local</span>
            </div>

            {infoImportada && !infoImportada.configurado && (
              <p className="morph-voz-ajuda">
                Pasta de entrada <code>MORPH_LOCUCOES</code> não configurada no servidor. Quando ativa, importa arquivos
                WAV, MP3, FLAC, OGG, M4A ou AAC diretamente para o projeto do Motor MORPH.
              </p>
            )}

            <form className="morph-voz-cartao" onSubmit={(e) => void submeterLocucao(e)}>
              <div className="morph-voz-locucao-grade">
                <div className="morph-voz-campo">
                  <label htmlFor={`${idBase}-projeto-locucao`}>Projeto no Motor MORPH</label>
                  <input
                    id={`${idBase}-projeto-locucao`}
                    type="text"
                    value={projetoLocucao}
                    onChange={(e) => setProjetoLocucao(e.target.value)}
                    placeholder="ex.: proj-001"
                    disabled={Boolean(infoImportada && !infoImportada.configurado)}
                  />
                </div>
                <div className="morph-voz-campo">
                  <label htmlFor={`${idBase}-arquivo-locucao`}>Arquivo na pasta de entrada</label>
                  <input
                    id={`${idBase}-arquivo-locucao`}
                    type="text"
                    value={arquivoLocucao}
                    onChange={(e) => setArquivoLocucao(e.target.value)}
                    placeholder="ex.: locucao.wav"
                    disabled={Boolean(infoImportada && !infoImportada.configurado)}
                  />
                </div>
              </div>
              <div>
                <button
                  type="submit"
                  className="botao botao-secundario"
                  disabled={
                    importandoLocucao ||
                    Boolean(infoImportada && !infoImportada.configurado) ||
                    !projetoLocucao.trim() ||
                    !arquivoLocucao.trim()
                  }
                >
                  <FolderInput size={16} aria-hidden />
                  {importandoLocucao ? 'Importando…' : 'Importar locução para o projeto'}
                </button>
              </div>
            </form>

            {erroLocucao && (
              <div className="morph-voz-aviso" data-tom="erro" role="alert">
                <AlertTriangle size={18} aria-hidden />
                <div>{erroLocucao}</div>
              </div>
            )}

            {resultadoLocucao && (
              <div className="morph-voz-aviso" data-tom="ok" role="status">
                <CheckCircle2 size={18} aria-hidden />
                <div>
                  <strong>{resultadoLocucao.arquivo}</strong> importada ({(resultadoLocucao.bytes / 1024).toFixed(1)} KB)
                  · SHA-256 <span className="morph-voz-codigo">{resultadoLocucao.sha256.slice(0, 16)}…</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

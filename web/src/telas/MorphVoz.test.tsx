import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { AjustesVozVersao, ProvedorVozInfo } from '../../../shared/morph';
import { renderizarApp } from '../teste/renderizar';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.location.hash = '#/';
});

const PROVEDORES_CONFIGURADOS: ProvedorVozInfo[] = [
  {
    id: 'fish',
    nome: 'Fish Audio',
    configurado: true,
    custo: 'pago',
    observacao: 'Listar vozes é leitura e não gasta; gerar áudio só com autorização de gasto registrada.',
  },
  {
    id: 'google',
    nome: 'Google Text-to-Speech',
    configurado: false,
    custo: 'pago',
    observacao: 'Listar vozes é leitura e não gasta; gerar áudio só com autorização de gasto registrada.',
  },
  {
    id: 'importada',
    nome: 'Locução importada',
    configurado: true,
    custo: 'nenhum',
    observacao: 'A voz gravada do canal; o motor só normaliza.',
  },
];

// WAV RIFF mínimo válido em base64 (46 bytes) para validar decodificação e player sem rede.
const WAV_MINIMO_BASE64 = btoa('RIFF&\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00@\x1f\x00\x00\x80>\x00\x00\x02\x00\x10\x00data\x02\x00\x00\x00\x00\x00');

it('renderiza MORPH / Vozes com estado da conexão, seleção Fish e reprodução de amostra sem chamar Google', async () => {
  const pedidos: { url: string; metodo: string; headers: Headers; corpo: unknown }[] = [];
  const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const metodo = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    pedidos.push({ url, metodo, headers, corpo });

    if (url === '/api/morph/voz/provedores') {
      return Response.json(PROVEDORES_CONFIGURADOS);
    }
    if (url === '/api/morph/arquivos/canais') {
      return Response.json({ canais: [] });
    }
    if (url.startsWith('/api/morph/voz/vozes?')) {
      const qs = new URL(url, 'http://localhost').searchParams;
      if (qs.get('provedor') === 'fish' && qs.get('busca') === 'Patrick') {
        return Response.json([
          { id: '1a975db6f1be40f4bed2bcc5e495301d', nome: 'Patrick Jane', idioma: 'pt' },
        ]);
      }
      return Response.json([
        { id: '1a975db6f1be40f4bed2bcc5e495301d', nome: 'Patrick Jane', idioma: 'pt' },
        { id: '0ba1afd27db44eb2b4cb27fd331b93aa', nome: 'Narrador Ciências', idioma: 'pt' },
      ]);
    }
    if (url === '/api/morph/voz/amostra' && metodo === 'POST') {
      return Response.json({
        formato: 'wav',
        base64: WAV_MINIMO_BASE64,
        simulada: true,
        provedor: 'fish',
        voz: (corpo as { voz: string }).voz,
      });
    }
    return Response.json({ erro: `Rota não esperada: ${url}` }, { status: 404 });
  }));

  renderizarApp(undefined, '#/morph/voz');

  expect(await screen.findByRole('heading', { level: 1, name: 'Voz e narração' })).toBeInTheDocument();
  const listaProvedores = await screen.findByRole('list', { name: 'Estado dos provedores de voz' });
  expect(within(listaProvedores).getByText('Fish Audio')).toBeInTheDocument();
  expect(within(listaProvedores).getByText('Google Text-to-Speech')).toBeInTheDocument();
  expect(within(listaProvedores).getByText('Sem chave')).toBeInTheDocument();

  // Lista Fish carregada automaticamente; nenhuma chamada automática ao Google.
  const listaVozes = await screen.findByRole('list', { name: 'Vozes disponíveis em Fish Audio' });
  expect(within(listaVozes).getByText('Patrick Jane')).toBeInTheDocument();
  expect(within(listaVozes).getByText('Narrador Ciências')).toBeInTheDocument();
  expect(pedidos.some((p) => p.url.includes('provedor=google'))).toBe(false);

  // Filtro de busca no catálogo Fish
  await userEvent.type(screen.getByLabelText('Buscar título'), 'Patrick');
  await userEvent.click(screen.getByRole('button', { name: 'Listar vozes' }));
  await waitFor(() => {
    expect(pedidos.some((p) => p.url.includes('provedor=fish') && p.url.includes('busca=Patrick'))).toBe(true);
  });

  // Reprodução real de amostra com cabeçalho X-Painel e elemento <audio>
  await userEvent.click(screen.getByRole('button', { name: 'Gerar e reproduzir amostra' }));
  const player = (await screen.findByLabelText('Reprodutor da amostra de voz')) as HTMLAudioElement;
  expect(player.getAttribute('src')).toBeTruthy();
  expect(screen.getByText('Simulada (sem custo)')).toBeInTheDocument();
  await waitFor(() => expect(playSpy).toHaveBeenCalled());

  const pedidoAmostra = pedidos.find((p) => p.url === '/api/morph/voz/amostra');
  expect(pedidoAmostra?.headers.get('x-painel')).toBe('1');
  expect(pedidoAmostra?.corpo).toEqual({
    provedor: 'fish',
    voz: '1a975db6f1be40f4bed2bcc5e495301d',
    texto: 'Olá, teste curto de narração no MORPH Studio.',
  });

  // Alternar para a aba Google TTS mantém suporte sem disparar chamada automática ao Google.
  await userEvent.click(screen.getByRole('button', { name: 'Google TTS (integrado)' }));
  expect(
    screen.getByText(/Google Text-to-Speech permanece integrado sem chamadas automáticas/i),
  ).toBeInTheDocument();
  expect(pedidos.some((p) => p.url.includes('provedor=google'))).toBe(false);
});

it('exibe bloqueios claros quando falta chave da Fish ou autorização de gasto (409 gasto_pendente)', async () => {
  const pedidos: string[] = [];
  let fishConfigurado = false;

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    pedidos.push(url);
    if (url === '/api/morph/voz/provedores') {
      return Response.json([
        { ...PROVEDORES_CONFIGURADOS[0]!, configurado: fishConfigurado },
        PROVEDORES_CONFIGURADOS[1]!,
        { ...PROVEDORES_CONFIGURADOS[2]!, configurado: false },
      ]);
    }
    if (url === '/api/morph/arquivos/canais') {
      return Response.json({ canais: [] });
    }
    if (url.startsWith('/api/morph/voz/vozes?')) {
      return Response.json([{ id: '1a975db6f1be40f4bed2bcc5e495301d', nome: 'Patrick Jane', idioma: 'pt' }]);
    }
    if (url === '/api/morph/voz/amostra') {
      return Response.json(
        {
          erro: 'Gerar áudio em fish pode gastar crédito: falta a autorização do Samuel registrada. Nada foi enviado ao provedor.',
          codigo: 'gasto_pendente',
        },
        { status: 409 },
      );
    }
    return Response.json({ erro: 'Não encontrado' }, { status: 404 });
  }));

  renderizarApp(undefined, '#/morph/voz');

  expect(await screen.findByText(/Fish Audio sem credencial configurada/i)).toBeInTheDocument();
  expect(pedidos.some((u) => u.startsWith('/api/morph/voz/vozes'))).toBe(false);

  // Após configurar a chave no servidor, atualizar estado lista vozes mas respeita 409 gasto_pendente na síntese.
  fishConfigurado = true;
  await userEvent.click(screen.getByRole('button', { name: /Atualizar estado/i }));
  expect(await screen.findByText('Patrick Jane')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Gerar e reproduzir amostra' }));
  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent(/Autorização de gasto pendente/i);
  expect(alerta).toHaveTextContent(/Nada foi enviado ao provedor/i);
});

it('configura ajustes versionados por canal e importa locução sem trocar a voz oficial automaticamente', async () => {
  const pedidos: { url: string; metodo: string; corpo: unknown }[] = [];
  const v1: AjustesVozVersao = {
    versao: 1,
    valores: { velocidade: 1, pausas: 'padrao', idioma: 'pt-BR' },
    criadoEm: '2026-12-13T12:00:00.000Z',
    nota: 'inicial',
  };
  let historico: AjustesVozVersao[] = [v1];

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const metodo = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    pedidos.push({ url, metodo, corpo });

    if (url === '/api/morph/voz/provedores') return Response.json(PROVEDORES_CONFIGURADOS);
    if (url === '/api/morph/arquivos/canais') {
      return Response.json({
        canais: [{ id: 'beth', nome: 'Canal da Beth', pasta: '02-beth' }],
      });
    }
    if (url.startsWith('/api/morph/voz/vozes?')) {
      return Response.json([
        { id: '0ba1afd27db44eb2b4cb27fd331b93aa', nome: 'Outra Voz Fish', idioma: 'pt' },
        { id: '2cb2afd27db44eb2b4cb27fd331b93bb', nome: 'Terceira Voz Fish', idioma: 'pt' },
      ]);
    }
    if (url === '/api/morph/voz/canais/02-beth' && metodo === 'GET') {
      return Response.json({
        canal: '02-beth',
        oficial: {
          provedor: 'fish',
          id: '1a975db6f1be40f4bed2bcc5e495301d',
          nome: 'Patrick Jane',
          origem: 'brain',
        },
        ajustes: historico[0] ?? null,
        historico,
      });
    }
    if (url === '/api/morph/voz/canais/02-beth/ajustes' && metodo === 'POST') {
      const recebido = corpo as { valores: AjustesVozVersao['valores']; nota?: string };
      const nova: AjustesVozVersao = {
        versao: historico.length + 1,
        valores: recebido.valores,
        criadoEm: '2026-12-13T14:00:00.000Z',
        nota: recebido.nota ?? null,
      };
      historico = [nova, ...historico];
      return Response.json(nova, { status: 201 });
    }
    if (url === '/api/morph/voz/locucao' && metodo === 'POST') {
      return Response.json(
        { arquivo: 'locucao.wav', bytes: 32768, sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
        { status: 201 },
      );
    }
    return Response.json({ erro: 'Rota inesperada' }, { status: 404 });
  }));

  renderizarApp(undefined, '#/morph/voz');

  // Canal descoberto carregado automaticamente com voz oficial do TARS-BRAIN.
  expect(await screen.findByText('Voz oficial · 02-beth')).toBeInTheDocument();
  expect(screen.getByText('Origem: TARS-BRAIN')).toBeInTheDocument();
  expect(screen.getByText('1a975db6f1be40f4bed2bcc5e495301d')).toBeInTheDocument();

  // Selecionar outra voz no catálogo NÃO altera a voz oficial do canal.
  // A primeira voz do catálogo já vem pré-selecionada para amostra; escolhemos a outra.
  await userEvent.click(await screen.findByRole('button', { name: 'Selecionar' }));
  expect(screen.getAllByRole('button', { name: 'Selecionada' })).toHaveLength(1);
  expect(screen.getByText('1a975db6f1be40f4bed2bcc5e495301d')).toBeInTheDocument();

  // Salvar ajustes grava apenas velocidade, pausas, idioma e nota (sem campo de voz oficial).
  const campoVelocidade = screen.getByLabelText('Velocidade (0,7 a 1,3)');
  fireEvent.change(campoVelocidade, { target: { value: '1.1' } });
  await userEvent.selectOptions(screen.getByLabelText('Pausas'), 'longas');
  await userEvent.type(screen.getByLabelText(/Nota da versão/i), 'cadência tutorial');
  await userEvent.click(screen.getByRole('button', { name: 'Gravar versão de ajustes' }));

  expect(await screen.findByText(/Versão v2 gravada para 02-beth/i)).toBeInTheDocument();
  expect(screen.getByText('Vigente: v2')).toBeInTheDocument();
  expect(screen.getByText('1a975db6f1be40f4bed2bcc5e495301d')).toBeInTheDocument();

  const postAjustes = pedidos.find((p) => p.url === '/api/morph/voz/canais/02-beth/ajustes');
  expect(postAjustes?.corpo).toEqual({
    valores: { velocidade: 1.1, pausas: 'longas', idioma: 'pt-BR' },
    nota: 'cadência tutorial',
  });

  // Importação de locução gravada sem custo
  await userEvent.type(screen.getByLabelText('Projeto no Motor MORPH'), 'proj-001');
  await userEvent.type(screen.getByLabelText('Arquivo na pasta de entrada'), 'locucao.wav');
  await userEvent.click(screen.getByRole('button', { name: 'Importar locução para o projeto' }));
  expect(await screen.findByText(/32\.0 KB/i)).toBeInTheDocument();
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { rotaFilaMorph, rotaRevisao, rotaRevisaoMorph, useParametrosRota } from '../lib/rota';
import { PaginaFilaMorph, PaginaRevisaoMorph } from './ReviewEsteira';
import { ReviewCenter } from './Revisao';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hash1 = 'a'.repeat(64);
const hash2 = 'b'.repeat(64);

it('preserva rotas históricas e gera links exatos por revisão MORPH', () => {
  expect(rotaRevisao('rev-legacy', 'roteiro')).toBe('#/revisao/rev-legacy/artefato/roteiro');
  expect(rotaFilaMorph('canal-a', 'ep001')).toBe('#/revisao/morph/canal-a/ep001');
  expect(rotaRevisaoMorph('canal-a', 'ep001', 'rev-0001', hash1)).toBe(
    `#/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`,
  );
});

it('lista fila da esteira com links exatos por revisão e indica revisão superada', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    canal: 'canal-a',
    episodio: 'ep001',
    cabeca: { id: 'rev-0002', hash: hash2 },
    entradas: [
      {
        id: 1,
        canal: 'canal-a',
        episodio: 'ep001',
        etapa: 'previa_480p',
        revisaoId: 'rev-0001',
        hash: hash1,
        criadoEm: '2026-12-13T10:00:00Z',
        registradoPor: 'esteira',
        previa: {
          arquivo: 'episodios/ep001/_PREVIEWS/previa.mp4',
          sha256: 'c'.repeat(64),
          altura: 480,
          duracaoS: 12,
          revisaoHash: hash1,
          camadas: { narracao: true, animacao: true, soundDesign: true },
          audio: { codec: 'aac', canais: 2, picoDb: -6 },
        },
        situacao: 'superada',
        decisao: null,
        link: {
          canal: 'canal-a',
          episodio: 'ep001',
          revisaoId: 'rev-0001',
          hash: hash1,
          api: '/api/morph/review/canal-a/ep001/revisoes/rev-0001',
          caminho: `/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`,
        },
        atual: { id: 'rev-0002', hash: hash2 },
      },
    ],
  })));

  render(<PaginaFilaMorph canal="canal-a" episodio="ep001" />);

  const linkExato = await screen.findByRole('link', { name: /Abrir revisão exata/i });
  expect(linkExato).toHaveAttribute('href', `#/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`);
  expect(screen.getByText('Superada')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'rev-0002' })).toHaveAttribute(
    'href',
    `#/revisao/morph/canal-a/ep001/rev-0002?hash=${hash2}`,
  );
});

it('exibe prévia 480p, envia feedback preso ao hash e trata conflito 409 de hash obsoleto', async () => {
  const chamadas: { url: string; body: Record<string, unknown> }[] = [];
  let responderConflito = false;

  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      chamadas.push({ url, body });
      if (responderConflito) {
        return Response.json(
          {
            erro: 'O hash informado não é o desta revisão: nada migra para outra revisão.',
            codigo: 'HASH_OBSOLETO',
            hash: hash2,
            atual: { id: 'rev-0002', hash: hash2 },
          },
          { status: 409 },
        );
      }
      return Response.json({ id: 10, memoria: 'registrada' }, { status: 201 });
    }
    return Response.json({
      link: {
        canal: 'canal-a',
        episodio: 'ep001',
        revisaoId: 'rev-0001',
        hash: hash1,
        api: '/api/morph/review/canal-a/ep001/revisoes/rev-0001',
        caminho: `/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`,
      },
      revisao: {
        id: 'rev-0001',
        seq: 1,
        parentId: null,
        origin: 'IMPORTACAO',
        canal: 'canal-a',
        episodio: 'ep001',
        autor: 'ana',
        criadoEm: '2026-12-13T10:00:00Z',
        nota: null,
        restauradaDe: null,
        hash: hash1,
        integra: true,
      },
      timeline: { cenas: [{ id: 's1', titulo: 'Abertura' }] },
      atual: true,
      cabeca: { id: 'rev-0001', hash: hash1 },
      decisoes: [],
      feedback: [],
      entradas: [
        {
          id: 5,
          canal: 'canal-a',
          episodio: 'ep001',
          etapa: 'previa_480p',
          revisaoId: 'rev-0001',
          hash: hash1,
          criadoEm: '2026-12-13T10:00:00Z',
          registradoPor: 'esteira',
          previa: {
            arquivo: 'episodios/ep001/_PREVIEWS/previa.mp4',
            sha256: 'c'.repeat(64),
            altura: 480,
            duracaoS: 9,
            revisaoHash: hash1,
            camadas: { narracao: true, animacao: true, soundDesign: true },
            audio: { codec: 'aac', canais: 2, picoDb: -6 },
          },
          situacao: 'pendente',
          decisao: null,
          link: {
            canal: 'canal-a',
            episodio: 'ep001',
            revisaoId: 'rev-0001',
            hash: hash1,
            api: '/api/morph/review/canal-a/ep001/revisoes/rev-0001',
            caminho: `/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`,
          },
          atual: null,
        },
      ],
    });
  }));

  render(<PaginaRevisaoMorph canal="canal-a" episodio="ep001" referencia="rev-0001" hashEsperado={hash1} />);

  await screen.findByText('Prévia 480p verificada');
  expect(screen.getByText('Narração')).toBeInTheDocument();
  expect(screen.getByText('Animação')).toBeInTheDocument();
  expect(screen.getByText('Sound design')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Cena'), { target: { value: 's1' } });
  fireEvent.change(screen.getByLabelText(/Timecode/i), { target: { value: '3.5' } });
  fireEvent.change(screen.getByLabelText('Comentário'), { target: { value: 'Ajustar corte' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar comentário' }));

  await waitFor(() => expect(chamadas).toHaveLength(1));
  expect(chamadas[0]!.body).toEqual({
    hash: hash1,
    texto: 'Ajustar corte',
    cena: 's1',
    timecodeS: 3.5,
  });

  responderConflito = true;
  fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));

  await screen.findByText(/O hash informado não é o desta revisão/);
  expect(screen.getByRole('link', { name: /Ir para a revisão atual \(rev-0002\)/ })).toHaveAttribute(
    'href',
    `#/revisao/morph/canal-a/ep001/rev-0002?hash=${hash2}`,
  );
});

it('exibe links da fila da esteira no Review Center e resolve pathname sem hash', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/revisoes') return Response.json([]);
    if (url === '/api/morph/arquivos/canais') return Response.json({ canais: [{ id: 'canal-a', nome: 'Canal A' }] });
    if (url === '/api/morph/arquivos/canais/canal-a/episodios') {
      return Response.json({ episodios: [{ episodio: 'ep001', titulo: 'Episódio 1' }], problemas: [] });
    }
    return Response.json({});
  }));

  render(<ReviewCenter />);
  const linkFila = await screen.findByRole('link', { name: /Abrir fila da esteira/i });
  expect(linkFila).toHaveAttribute('href', '#/revisao/morph/canal-a/ep001');

  window.history.replaceState({}, '', `/revisao/morph/canal-a/ep001/rev-0001?hash=${hash1}`);
  window.location.hash = '';
  function Sonda() {
    const p = useParametrosRota();
    return <span data-testid="rota">{JSON.stringify(p)}</span>;
  }
  render(<Sonda />);
  expect(screen.getByTestId('rota')).toHaveTextContent(`"tela":"revisao_morph"`);
  expect(screen.getByTestId('rota')).toHaveTextContent(`"hash":"${hash1}"`);
  window.history.replaceState({}, '', '/');
});

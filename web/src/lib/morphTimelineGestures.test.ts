import { describe, expect, it } from 'vitest';
import { apararQuadros, deslocamentoSemColisao, imantarQuadro } from './morphTimelineGestures';

describe('gestos MORPH adaptados do editor Pandora', () => {
  it('encaixa no marcador mais próximo e mantém histerese', () => {
    const alvos = [{ quadro: 100, tipo: 'borda' }, { quadro: 102, tipo: 'agulha' }];
    expect(imantarQuadro(101, alvos).quadro).toBe(102);
    expect(imantarQuadro(110, alvos, true, 102).quadro).toBe(102);
  });

  it('resolve movimento para uma posição sem colisão ou informa que não há posição', () => {
    const clip = [{ id: 'a', inicio: 0, dur: 10, trilha: 'v1' }];
    const other = [{ id: 'b', inicio: 10, dur: 10, trilha: 'v1' }];
    expect(deslocamentoSemColisao(clip, 12, other)).toBe(20);
    expect(deslocamentoSemColisao(clip, -12, other)).toBe(0);
  });

  it('apara na borda vizinha e conserva a entrada do clipe', () => {
    const actual = apararQuadros({ inicio: 10, dur: 20, entrada: 5 }, 'esq', 18, [{ inicio: 0, dur: 15 }]);
    expect(actual).toEqual({ inicio: 18, dur: 12, entrada: 13 });
  });
});

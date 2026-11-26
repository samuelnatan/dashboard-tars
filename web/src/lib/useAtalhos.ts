import { useEffect } from 'react';
import { irPara } from './rota';

function digitando(alvo: EventTarget | null): boolean {
  const el = alvo as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/**
 * Atalhos do PRD §3.1: `g h` Home, `g f` Foco, `f` focar na tarefa selecionada,
 * `espaço` pausa/retoma o foco.
 */
/**
 * `alternarPausa` devolve `true` quando o atalho tem dono (há sessão); só então
 * o padrão do Espaço (rolar a página) é cancelado.
 */
export function useAtalhos(alternarPausa: () => boolean) {
  useEffect(() => {
    let prefixoG = 0;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || digitando(e.target)) return;
      const tecla = e.key.toLowerCase();
      if (prefixoG && Date.now() - prefixoG < 1200) {
        prefixoG = 0;
        if (tecla === 'h') return irPara('home');
        if (tecla === 'f') return irPara('foco');
        if (tecla === 'c') return irPara('canais');
        if (tecla === 'l') return irPara('lowticket');
      }
      if (tecla === 'g') {
        prefixoG = Date.now();
        return;
      }
      if (tecla === 'f') {
        const cartao = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-tarefa-id]');
        const botao = cartao?.querySelector<HTMLButtonElement>('[data-acao="focar"]');
        if (botao && !botao.disabled) {
          e.preventDefault();
          botao.click();
        }
        return;
      }
      if (e.key === ' ') {
        // Espaço num botão ou link já tem dono.
        const ativo = document.activeElement as HTMLElement | null;
        if (ativo && ativo !== document.body && ativo.matches('button, a, [role="button"], summary')) return;
        // Segurar o Espaço repete a tecla: só o primeiro toque conta.
        if (e.repeat) return;
        if (alternarPausa()) e.preventDefault();
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [alternarPausa]);
}

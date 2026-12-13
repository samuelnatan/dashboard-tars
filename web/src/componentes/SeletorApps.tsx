import { Check, ChevronsUpDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { apps, type AppId } from '../lib/apps';

/** Seletor global de aplicações: botão que abre uma lista de links (o hash continua sendo o roteador). */
export function SeletorApps({ atual }: { atual: AppId }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const idLista = useId();
  const app = apps.find((a) => a.id === atual) ?? apps[0]!;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const fechar = () => setAberto(false);
    document.addEventListener('mousedown', fora);
    window.addEventListener('hashchange', fechar); // trocar de rota fecha a lista
    return () => {
      document.removeEventListener('mousedown', fora);
      window.removeEventListener('hashchange', fechar);
    };
  }, [aberto]);

  return (
    <div
      className="seletor-apps"
      ref={raiz}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && aberto) {
          setAberto(false);
          botao.current?.focus();
        }
      }}
    >
      <button
        ref={botao}
        type="button"
        className="seletor-apps-botao"
        aria-expanded={aberto}
        aria-controls={idLista}
        aria-label={`Aplicação: ${app.nome}. Trocar de aplicação`}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="seletor-apps-marca" aria-hidden data-app={app.id}>{app.id === 'morph' ? 'M' : 'T'}</span>
        <span className="nav-rotulo seletor-apps-nome">{app.nome}</span>
        <ChevronsUpDown size={16} aria-hidden className="nav-rotulo" />
      </button>
      {aberto && (
        <ul id={idLista} className="seletor-apps-lista" aria-label="Aplicações">
          {apps.map((a) => (
            <li key={a.id}>
              <a
                href={a.entrada}
                className="seletor-apps-opcao"
                aria-current={a.id === atual ? 'true' : undefined}
              >
                <span className="seletor-apps-marca" aria-hidden data-app={a.id}>{a.id === 'morph' ? 'M' : 'T'}</span>
                <span className="seletor-apps-textos">
                  <span className="seletor-apps-titulo">{a.nome}</span>
                  <span className="seletor-apps-desc">{a.descricao}</span>
                </span>
                {a.id === atual && <Check size={16} aria-hidden />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

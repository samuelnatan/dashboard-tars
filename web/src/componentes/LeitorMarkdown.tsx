import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BookOpen, Copy, Download, Maximize2, Minimize2, Type, X } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ArtefatoRevisao, RevisaoVideo } from '../dados/contrato';
import '../estilos/leitor.css';

const preferenciasKey = 'tars:preferencias-leitor';
const opcoes = {
  fonte: { rotulo: 'Tamanho da fonte', valores: [16, 18, 20, 24], sufixo: ' px' },
  entrelinha: { rotulo: 'Entrelinha', valores: [1.45, 1.65, 1.85, 2.05], sufixo: '' },
  largura: { rotulo: 'Largura da coluna', valores: [58, 68, 78], sufixo: ' ch' },
};
const padroes = { fonte: 18, entrelinha: 1.65, largura: 68 };
type Preferencias = typeof padroes;
const ajustes = Object.keys(opcoes) as (keyof Preferencias)[];

function lerPreferencias(): Preferencias {
  const valores = { ...padroes };
  try {
    const salvas = JSON.parse(localStorage.getItem(preferenciasKey) ?? '{}') as Partial<Preferencias>;
    for (const ajuste of ajustes) {
      const valor = salvas?.[ajuste];
      if (valor !== undefined && opcoes[ajuste].valores.includes(valor)) valores[ajuste] = valor;
    }
  } catch { /* Mantém os valores padrão sem armazenamento. */ }
  return valores;
}

function salvarLocal(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor); } catch { /* O leitor continua disponível sem armazenamento. */ }
}

function lerPosicao(chave: string) {
  try { return Number(localStorage.getItem(chave)) || 0; } catch { return 0; }
}
const rotulosEstado: Record<RevisaoVideo['estado'], string> = {
  aguardando_revisao: 'Aguardando revisão', substituida: 'Substituída', aprovada: 'Aprovada', reprovada: 'Reprovada',
};
const textoDoNo = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textoDoNo).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return textoDoNo((node.props as { children?: ReactNode }).children);
  }
  return '';
};

export function LeitorMarkdown({ revisao, artefato, fechar, feedback }: {
  revisao: RevisaoVideo;
  artefato: ArtefatoRevisao;
  fechar: () => void;
  feedback?: (ancora: string | null) => ReactNode;
}) {
  const endpoint = `/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(artefato.id)}`;
  const posicaoKey = `tars:posicao-leitor:${endpoint}:${artefato.sha256}`;
  const nome = artefato.caminho.split(/[\\/]/).at(-1) ?? artefato.papel;
  const dialogo = useRef<HTMLDialogElement>(null);
  const leitura = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [preferencias, setPreferencias] = useState(lerPreferencias);
  const [ajustando, setAjustando] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const [ancora, setAncora] = useState<string | null>(null);

  useEffect(() => {
    const modal = dialogo.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    const controle = new AbortController();
    void fetch(endpoint, { signal: controle.signal }).then(async resposta => {
      if (!resposta.ok) throw new Error('Arquivo indisponível.');
      setTexto(await resposta.text());
    }).catch(() => { if (!controle.signal.aborted) setAviso('Não foi possível carregar o documento.'); });
    return () => controle.abort();
  }, [endpoint]);
  useEffect(() => {
    if (texto !== null && leitura.current) leitura.current.scrollTop = lerPosicao(posicaoKey);
  }, [posicaoKey, texto]);

  function atualizarPreferencia(ajuste: keyof Preferencias, valor: number) {
    const novas = { ...preferencias, [ajuste]: valor };
    setPreferencias(novas);
    salvarLocal(preferenciasKey, JSON.stringify(novas));
  }

  const indice: { id: string; titulo: string }[] = [];
  const titulos = new Map<string, number>();
  const renderHeading = (Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', children: ReactNode) => {
    const titulo = textoDoNo(children);
    const chave = titulo.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'secao';
    const numero = (titulos.get(chave) ?? 0) + 1;
    titulos.set(chave, numero);
    const id = `secao-${chave}-${numero}`;
    indice.push({ id, titulo });
    return <div className="reader-heading"><Tag id={id}>{children}</Tag>
      {feedback && <button type="button" className="reader-anchor" aria-label={`Comentar na seção ${titulo}`}
        onClick={() => { setAncora(titulo); leitura.current?.querySelector('.reader-feedback')?.scrollIntoView(); }}>Comentar</button>}</div>;
  };

  async function copiar() {
    if (texto === null) return;
    try { await navigator.clipboard.writeText(texto); setAviso('Documento copiado.'); }
    catch { setAviso('A área de transferência está indisponível.'); }
  }

  return <dialog ref={dialogo} className="document-reader" data-expandido={expandido} aria-label="Leitor de documentos"
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); fechar(); }}>
    <header className="reader-header">
      <div><p className="review-kicker">{revisao.canal_id} · {revisao.video_id} · {revisao.linha ?? 'principal'}</p>
        <h2>{nome.toUpperCase() === 'ROTEIRO-NARRADO.MD' ? revisao.titulo : nome}</h2>
        <p>{artefato.papel} · {artefato.versao} · {new Date(revisao.criada_em).toLocaleDateString('pt-BR')} · {rotulosEstado[revisao.estado]}</p></div>
      <button type="button" aria-label="Fechar documento" onClick={fechar}><X size={20} /></button>
    </header>
    <div className="reader-toolbar">
      <span className="reader-mode"><BookOpen size={16} aria-hidden /> Normal</span>
      <button type="button" aria-label="Preferências de leitura" aria-expanded={ajustando} onClick={() => setAjustando(!ajustando)}>
        <Type size={17} />
      </button>
      <button type="button" aria-label="Copiar documento" disabled={texto === null} onClick={() => void copiar()}><Copy size={17} /></button>
      <a href={endpoint} download={nome} aria-label="Baixar original"><Download size={17} /></a>
      <button type="button" aria-label={expandido ? 'Restaurar tamanho' : 'Expandir leitor'} onClick={() => setExpandido(!expandido)}>
        {expandido ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
      {aviso && <span role="status">{aviso}</span>}
    </div>
    {ajustando && <div className="reader-settings" role="group" aria-label="Preferências de leitura">
      {ajustes.map(ajuste => <label key={ajuste}>{opcoes[ajuste].rotulo}
        <select value={preferencias[ajuste]} onChange={event => atualizarPreferencia(ajuste, Number(event.target.value))}>
          {opcoes[ajuste].valores.map(valor => <option key={valor} value={valor}>{valor}{opcoes[ajuste].sufixo}</option>)}
        </select>
      </label>)}
    </div>}
    <div ref={leitura} className="reader-scroll" style={{
      '--reader-size': `${preferencias.fonte}px`, '--reader-leading': preferencias.entrelinha, '--reader-width': `${preferencias.largura}ch`,
    } as CSSProperties} onScroll={event => salvarLocal(posicaoKey, String(event.currentTarget.scrollTop))}>
      {texto === null && !aviso && <p role="status">Carregando documento…</p>}
      {texto !== null &&
        <article className="reader-content">
          <Markdown skipHtml remarkPlugins={[remarkGfm]}
            urlTransform={(url, key) => {
              if (key === 'href' && (/^https:\/\//i.test(url) || /^#[^\s]*$/.test(url))) return url;
              if (/^(?:[a-z][a-z\d+.-]*:|[\\/#])/i.test(url)) return '';
              return url ? `${endpoint}/referencia?path=${encodeURIComponent(url)}` : '';
            }}
            components={{
              h1: ({ children }) => renderHeading('h1', children),
              h2: ({ children }) => renderHeading('h2', children),
              h3: ({ children }) => renderHeading('h3', children),
              h4: ({ children }) => renderHeading('h4', children),
              h5: ({ children }) => renderHeading('h5', children),
              h6: ({ children }) => renderHeading('h6', children),
              a: ({ href, children }) => href?.startsWith('#') ?
                <a href={href} onClick={event => {
                  event.preventDefault();
                  const heading = indice.find(item => item.id === href.slice(1) || item.id === `secao-${href.slice(1)}-1`);
                  if (heading) document.getElementById(heading.id)?.scrollIntoView();
                }}>{children}</a> : href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>,
              img: ({ src, alt }) => src ? <img src={src} alt={alt ?? ''} loading="lazy" /> : <span>{alt}</span>,
              table: ({ children }) => <div className="reader-table"><table>{children}</table></div>,
            }}>{texto}</Markdown>
        </article>}
      {feedback && <section className="reader-content reader-feedback" aria-label="Comentários da versão">{feedback(ancora)}</section>}
    </div>
    <IndiceLeitura leitura={leitura} texto={texto} />
  </dialog>;
}

function IndiceLeitura({ leitura, texto }: { leitura: React.RefObject<HTMLDivElement | null>; texto: string | null }) {
  const [itens, setItens] = useState<{ id: string; titulo: string }[]>([]);
  useEffect(() => {
    const headings = leitura.current?.querySelectorAll<HTMLElement>('.reader-content :is(h1,h2,h3,h4,h5,h6)[id]');
    const dados = Array.from(headings ?? [], node => ({
      id: node.id,
      titulo: Array.from(node.childNodes).filter(child => !(child instanceof HTMLButtonElement)).map(child => child.textContent).join(''),
    }));
    let ativo = true;
    queueMicrotask(() => { if (ativo) setItens(dados); });
    return () => { ativo = false; };
  }, [leitura, texto]);
  if (itens.length < 3) return null;
  return <details className="reader-index"><summary>Índice do documento</summary><ul>{itens.map(item => <li key={item.id}>
    <button type="button" onClick={() => document.getElementById(item.id)?.scrollIntoView()}>{item.titulo}</button>
  </li>)}</ul></details>;
}

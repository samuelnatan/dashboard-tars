import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Copy, Download, Maximize2, Minimize2, Type, X } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ArtefatoRevisao, RevisaoVideo } from '../dados/contrato';
import { blocosNarrados, eEstruturaNarrativa, eRoteiroNarrado, estruturaNarrativa, type BlocoNarrado } from '../lib/documentoNarrado';
import { AvisoRevisaoSubstituida } from './AvisoRevisaoSubstituida';
import { AvaliarBloco, NavegacaoBlocos, OuvirBloco, type AvaliacaoBloco, type ModoLeitura } from './ModosLeitura';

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
const modos: Record<ModoLeitura, string> = { normal: 'Normal', foco: 'Focus', visao: 'Overview', ouvir: 'Listen' };
type SessaoLeitura = {
  modo: ModoLeitura; bloco?: string; paragrafo: number; guia: boolean; velocidade?: number;
  avaliacoes: Record<string, AvaliacaoBloco>;
};
const sessaoInicial: SessaoLeitura = { modo: 'normal', paragrafo: 0, guia: false, avaliacoes: {} };
function lerSessao(chave: string): SessaoLeitura {
  try {
    const sessao = JSON.parse(localStorage.getItem(chave) ?? 'null') as SessaoLeitura | null;
    if (sessao && Object.hasOwn(modos, sessao.modo) && sessao.avaliacoes && Number.isSafeInteger(sessao.paragrafo)) return sessao;
  } catch { /* Abre a sessão padrão. */ }
  return sessaoInicial;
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

/** Origem alternativa do texto (roteiro do MORPH): o leitor, os modos e as preferências são os mesmos. */
export type FonteLeitor = { endpoint: string; estruturaEndpoint?: string | null };

export function LeitorMarkdown({ revisao, artefato, fechar, feedback, fonte }: {
  revisao: RevisaoVideo;
  artefato: ArtefatoRevisao;
  fechar: () => void;
  feedback?: (ancora: string | null) => ReactNode;
  fonte?: FonteLeitor;
}) {
  const endpoint = fonte?.endpoint ?? `/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(artefato.id)}`;
  const posicaoKey = `tars:posicao-leitor:${endpoint}:${artefato.sha256}`;
  const sessaoKey = `tars:sessao-leitor:${endpoint}:${artefato.sha256}`;
  const nome = artefato.caminho.split(/[\\/]/).at(-1) ?? artefato.papel;
  const narrado = eRoteiroNarrado(artefato.caminho);
  const estrutura = narrado && !fonte ? revisao.artefatos?.find(item => item.estado === 'disponivel' && eEstruturaNarrativa(item.caminho)) : undefined;
  const estruturaEndpoint = fonte ? fonte.estruturaEndpoint ?? undefined : estrutura && `/api/revisoes/${encodeURIComponent(revisao.id)}/artefatos/${encodeURIComponent(estrutura.id)}`;
  const dialogo = useRef<HTMLDialogElement>(null);
  const leitura = useRef<HTMLDivElement>(null);
  const artigo = useRef<HTMLElement>(null);
  const irParaBloco = useRef<string | null>(null);
  const blocoPartida = useRef<string | null>(null);
  const [texto, setTexto] = useState<string | null>(null);
  const [textoEstrutura, setTextoEstrutura] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [preferencias, setPreferencias] = useState(lerPreferencias);
  const [sessao, setSessao] = useState(() => lerSessao(sessaoKey));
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
    if (!estruturaEndpoint) return;
    const controle = new AbortController();
    void fetch(estruturaEndpoint, { signal: controle.signal }).then(async resposta => {
      if (resposta.ok) setTextoEstrutura(await resposta.text());
    }).catch(() => undefined);
    return () => controle.abort();
  }, [estruturaEndpoint]);
  useEffect(() => salvarLocal(sessaoKey, JSON.stringify(sessao)), [sessaoKey, sessao]);

  const blocos = useMemo(() => narrado && texto ? blocosNarrados(texto) : [], [narrado, texto]);
  const metadados = useMemo(() => textoEstrutura ? estruturaNarrativa(textoEstrutura) : null, [textoEstrutura]);
  const modo = blocos.length ? sessao.modo : 'normal';
  const indiceBloco = Math.max(0, blocos.findIndex(bloco => bloco.id === sessao.bloco));
  const bloco = blocos[indiceBloco];

  useLayoutEffect(() => {
    const area = leitura.current;
    if (!area || texto === null) return;
    if (modo === 'normal') {
      const destino = irParaBloco.current;
      irParaBloco.current = null;
      const heading = destino && area.querySelector<HTMLElement>(`[data-bloco="${destino}"]`);
      if (heading) heading.scrollIntoView({ block: 'start' });
      else area.scrollTop = lerPosicao(posicaoKey);
    } else {
      area.scrollTop = 0;
      area.querySelector('[data-paragrafo][data-ativo="true"]:not([data-paragrafo="0"])')?.scrollIntoView({ block: 'nearest' });
    }
  }, [modo, posicaoKey, sessaoKey, texto]);

  function selecionarModo(proximo: ModoLeitura, destino?: BlocoNarrado) {
    if (proximo === modo && !destino) return;
    if (proximo === 'normal' && !destino && bloco && blocoPartida.current !== bloco.id) destino = bloco;
    if (destino && proximo === 'normal') irParaBloco.current = destino.id;
    if (modo === 'normal' && proximo !== 'normal' && !destino && leitura.current) {
      const limite = leitura.current.getBoundingClientRect().top + 20;
      const anterior = Array.from(leitura.current.querySelectorAll<HTMLElement>('[data-bloco]'))
        .findLast(heading => heading.getBoundingClientRect().top <= limite);
      destino = blocos.find(bloco => bloco.id === anterior?.dataset.bloco) ?? blocos[0];
      blocoPartida.current = destino?.id ?? null;
    }
    setSessao(atual => ({
      ...atual, modo: proximo, bloco: destino?.id ?? atual.bloco,
      paragrafo: destino && destino.id !== atual.bloco ? 0 : atual.paragrafo,
    }));
  }

  function selecionarBloco(id: string) {
    if (id === bloco?.id) return;
    setSessao(atual => ({ ...atual, bloco: id, paragrafo: 0 }));
    if (leitura.current) leitura.current.scrollTop = 0;
  }

  function selecionarParagrafo(paragrafo: number) {
    setSessao(atual => ({ ...atual, paragrafo }));
    leitura.current?.querySelector(`[data-paragrafo="${paragrafo}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function atualizarPreferencia(ajuste: keyof Preferencias, valor: number) {
    const novas = { ...preferencias, [ajuste]: valor };
    setPreferencias(novas);
    salvarLocal(preferenciasKey, JSON.stringify(novas));
  }

  const avaliados = blocos.filter(({ id }) => sessao.avaliacoes[id]?.escolha || sessao.avaliacoes[id]?.comentario?.trim());
  const anterior = blocos[indiceBloco - 1];
  const proximo = blocos[indiceBloco + 1];

  function renderMarkdown(markdown: string, base: string, contexto?: BlocoNarrado, normal = false) {
    const titulos = new Map<string, number>();
    const indice: string[] = [];
    const renderHeading = (Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', children: ReactNode, linha?: number) => {
      const titulo = textoDoNo(children);
      const chave = titulo.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'secao';
      const numero = (titulos.get(chave) ?? 0) + 1;
      titulos.set(chave, numero);
      const id = `secao-${chave}-${numero}`;
      indice.push(id);
      const blocoId = normal ? blocos.find(bloco => bloco.linha === linha)?.id : undefined;
      return <div className="reader-heading"><Tag id={normal ? id : undefined} data-bloco={blocoId}>{children}</Tag>
        {normal && feedback && !narrado && <button type="button" className="reader-anchor" aria-label={`Comentar na seção ${titulo}`}
          onClick={() => { setAncora(titulo); leitura.current?.querySelector('.reader-feedback')?.scrollIntoView(); }}>Comentar</button>}</div>;
    };

    return <Markdown skipHtml remarkPlugins={[remarkGfm]}
      urlTransform={(url, key) => {
        if (key === 'href' && (/^https:\/\//i.test(url) || /^#[^\s]*$/.test(url))) return url;
        if (/^(?:[a-z][a-z\d+.-]*:|[\\/#])/i.test(url)) return '';
        return url ? `${base}/referencia?path=${encodeURIComponent(url)}` : '';
      }}
      components={{
        h1: ({ children, node }) => renderHeading('h1', children, node?.position?.start.line),
        h2: ({ children, node }) => renderHeading('h2', children, node?.position?.start.line),
        h3: ({ children, node }) => renderHeading('h3', children, node?.position?.start.line),
        h4: ({ children, node }) => renderHeading('h4', children, node?.position?.start.line),
        h5: ({ children, node }) => renderHeading('h5', children, node?.position?.start.line),
        h6: ({ children, node }) => renderHeading('h6', children, node?.position?.start.line),
        p: ({ children, node }) => {
          const indice = contexto?.linhasParagrafos.indexOf(node?.position?.start.line ?? -1) ?? -1;
          return <p data-paragrafo={indice >= 0 ? indice : undefined}
            data-ativo={indice >= 0 ? indice === sessao.paragrafo : undefined}>{children}</p>;
        },
        a: ({ href, children }) => href?.startsWith('#') ? (normal ? <a href={href} onClick={event => {
          event.preventDefault();
          const fragmento = href.slice(1);
          const id = indice.find(item => item === fragmento || item === `secao-${fragmento}-1`);
          if (id) leitura.current?.querySelector(`#${id}`)?.scrollIntoView();
        }}>{children}</a> : <span>{children}</span>) :
          href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>,
        img: ({ src, alt }) => src ? <img src={src} alt={alt ?? ''} loading="lazy" /> : <span>{alt}</span>,
        table: ({ children }) => <div className="reader-table"><table>{children}</table></div>,
      }}>{markdown}</Markdown>;
  }

  async function copiar() {
    if (texto === null) return;
    try { await navigator.clipboard.writeText(texto); setAviso('Documento copiado.'); }
    catch { setAviso('A área de transferência está indisponível.'); }
  }

  async function copiarAvaliacoes() {
    const linhas = avaliados.map(({ id, titulo }) => {
      const avaliacao = sessao.avaliacoes[id] ?? {};
      const escolha = avaliacao.escolha === 'gostei' ? 'Gostei' : avaliacao.escolha === 'melhorar' ? 'Alteração solicitada' : '';
      return [titulo, escolha, avaliacao.comentario?.trim()].filter(Boolean).join(' · ');
    });
    if (!linhas.length) { setAviso('Nenhum bloco avaliado.'); return; }
    try {
      await navigator.clipboard.writeText([`${revisao.titulo} · ${revisao.versao} · ${revisao.id}`, ...linhas].join('\n\n'));
      setAviso('Feedback dos blocos copiado.');
    } catch { setAviso('A área de transferência está indisponível.'); }
  }

  const navegacao = bloco && <NavegacaoBlocos
    anterior={anterior ? () => selecionarBloco(anterior.id) : undefined}
    proximo={proximo ? () => selecionarBloco(proximo.id) : undefined} />;

  return <dialog ref={dialogo} className="document-reader" data-expandido={expandido} aria-label="Leitor de documentos"
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); fechar(); }}>
    <header className="reader-header">
      <div><p className="review-kicker">{revisao.canal_id} · {revisao.video_id} · {revisao.linha ?? 'principal'}</p>
        <h2>{narrado ? 'Roteiro narrado' : nome}</h2>
        <p>{artefato.papel} · {artefato.versao} · {new Date(revisao.criada_em).toLocaleDateString('pt-BR')} · {rotulosEstado[revisao.estado]}</p></div>
      <button type="button" aria-label="Fechar documento" onClick={fechar}><X size={20} /></button>
    </header>
    <div className="reader-toolbar">
      {bloco ? <nav className="reader-modes" aria-label="Modo de leitura">
        {(Object.keys(modos) as ModoLeitura[]).map(item => <button type="button" key={item} aria-pressed={modo === item}
          onClick={() => selecionarModo(item)}>{modos[item]}</button>)}
      </nav> : <span className="reader-mode">Normal</span>}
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
    {bloco && (modo === 'foco' || modo === 'ouvir') && <div className="reader-block-picker">
      <label>Bloco <select value={bloco.id} onChange={event => selecionarBloco(event.target.value)}>
        {blocos.map(item => <option value={item.id} key={item.id}>{item.titulo}</option>)}
      </select></label>
      <div className="reader-progress">
        <progress aria-label="Progresso de leitura" max={blocos.length} value={indiceBloco + 1} />
        <span>{indiceBloco + 1} de {blocos.length}</span>
      </div>
    </div>}
    <div ref={leitura} className="reader-scroll" style={{
      '--reader-size': `${preferencias.fonte}px`, '--reader-leading': preferencias.entrelinha, '--reader-width': `${preferencias.largura}ch`,
    } as CSSProperties} onScroll={event => {
      if (modo === 'normal') salvarLocal(posicaoKey, String(event.currentTarget.scrollTop));
    }}>
      <AvisoRevisaoSubstituida revisao={revisao} />
      {texto === null && !aviso && <p role="status">Carregando documento…</p>}
      {texto !== null && modo === 'normal' && <article className="reader-content">
        {renderMarkdown(texto, endpoint, undefined, true)}
      </article>}
      {modo === 'visao' && <article className="reader-content reader-overview">
        {estruturaEndpoint && metadados?.introducao && renderMarkdown(metadados.introducao, estruturaEndpoint)}
        <h2>Timeline narrativa</h2>
        <ol>
          {blocos.map(item => <li key={item.id}>
            <h3>{item.titulo}</h3>
            {estruturaEndpoint && metadados?.blocos.get(item.id) && renderMarkdown(metadados.blocos.get(item.id)!, estruturaEndpoint)}
            <div className="reader-block-nav">
              <button type="button" aria-label={`Ler ${item.titulo} em Normal`} onClick={() => selecionarModo('normal', item)}>Ler em Normal</button>
              <button type="button" aria-label={`Ler ${item.titulo} em Focus`} onClick={() => selecionarModo('foco', item)}>Ler em Focus</button>
            </div>
          </li>)}
        </ol>
      </article>}
      {bloco && modo === 'foco' && <article className="reader-content reader-focused">
        <h2>{bloco.titulo}</h2>
        <label className="reader-guide-toggle"><input type="checkbox" checked={sessao.guia}
          onChange={event => setSessao(valor => ({ ...valor, guia: event.target.checked }))} /> Guia de parágrafos</label>
        {sessao.guia && bloco.linhasParagrafos.length > 1 && <NavegacaoBlocos paragrafos
          anterior={sessao.paragrafo > 0 ? () => selecionarParagrafo(sessao.paragrafo - 1) : undefined}
          proximo={sessao.paragrafo + 1 < bloco.linhasParagrafos.length ? () => selecionarParagrafo(sessao.paragrafo + 1) : undefined} />}
        <div className="reader-paragrafos" data-guia={sessao.guia}>{renderMarkdown(bloco.markdown, endpoint, bloco)}</div>
        {estruturaEndpoint && metadados?.blocos.get(bloco.id) && <details className="reader-block-meta">
          <summary>Estrutura do bloco</summary>{renderMarkdown(metadados.blocos.get(bloco.id)!, estruturaEndpoint)}
        </details>}
        <AvaliarBloco avaliacao={sessao.avaliacoes[bloco.id] ?? {}}
          salvar={valor => setSessao(atual => ({ ...atual, avaliacoes: { ...atual.avaliacoes, [bloco.id]: valor } }))}
          progresso={`${avaliados.length} de ${blocos.length} blocos avaliados`} copiar={() => void copiarAvaliacoes()} />
        {navegacao}
      </article>}
      {bloco && modo === 'ouvir' && <article className="reader-content reader-focused">
        <h2>{bloco.titulo}</h2>
        <OuvirBloco key={bloco.id} bloco={bloco.id} artigo={artigo} paragrafo={sessao.paragrafo} selecionar={selecionarParagrafo}
          velocidade={sessao.velocidade ?? 1} ajustarVelocidade={velocidade => setSessao(atual => ({ ...atual, velocidade }))}>
          <section ref={artigo} className="reader-paragrafos" data-guia="true" aria-label="Texto da leitura auxiliar">
            {renderMarkdown(bloco.markdown, endpoint, bloco)}
          </section>
        </OuvirBloco>
        {navegacao}
      </article>}
      {feedback && <section hidden={modo !== 'normal'} className="reader-content reader-feedback" aria-label="Comentários da versão">{feedback(ancora)}</section>}
    </div>
    {modo === 'normal' && <IndiceLeitura leitura={leitura} texto={texto} />}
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

import { MessageSquare, Plus, Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { rotasChat, type ConversaChat, type ConversaCompleta, type EstadoChat, type MensagemChat, type ReferenciaChat } from '../../../shared/morph-chat';
import { chaveReferencia, useReferenciasDisponiveis } from '../lib/chatContexto';
import '../estilos/chat-tars.css';

const CONSULTA_MOBILE = '(max-width: 720px)';
const INTERVALO_RESPOSTA_MS = 4000;

function useMobile(): boolean {
  const assinar = useCallback((f: () => void) => {
    if (typeof window.matchMedia !== 'function') return () => undefined;
    const m = window.matchMedia(CONSULTA_MOBILE);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return useSyncExternalStore(assinar, () => typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_MOBILE).matches, () => false);
}

async function json<T>(res: Response): Promise<T> {
  const corpo = await res.json().catch(() => ({})) as T & { erro?: string };
  if (!res.ok) throw new Error(corpo.erro ?? 'Falha na requisição.');
  return corpo;
}
const enviarJson = (url: string, corpo: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-painel': '1' }, body: JSON.stringify(corpo) });

const novoId = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `op-${Date.now()}-${Math.random().toString(36).slice(2)}`);

const rotuloTipo: Record<ReferenciaChat['tipo'], string> = { canal: 'Canal', video: 'Vídeo', item: 'Item', etapa: 'Etapa', revisao: 'Revisão', bloco: 'Bloco', cena: 'Cena', clipe: 'Clipe', timecode: 'Timecode', estilo: 'Estilo' };

function rotuloEstado(m: MensagemChat): string {
  if (m.estado === 'aguardando_aprovacao') return 'Rascunho: nada foi enviado. Confira as referências e aprove o envio.';
  if (m.estado === 'despachando') return 'Enviando...';
  if (m.estado === 'incerta') return `Handoff incerto: confira o Item do TARS e reconcilie antes de qualquer novo envio. ${m.detalhe ?? ''}`;
  if (m.estado === 'respondida') return m.modo === 'orca' ? `Respondido pelo TARS${m.item ? ` (Item #${m.item})` : ''}` : 'Respondido pela CLI direta';
  if (m.estado === 'enviada') return m.modo === 'orca' ? `Enviado ao TARS${m.item ? ` (Item #${m.item})` : ''}, aguardando resposta` : 'Enviado à CLI direta, aguardando resposta';
  if (m.estado === 'falhou') return `Falhou: ${m.detalhe ?? 'sem detalhe'}`;
  return `Não enviado${m.detalhe ? `: ${m.detalhe}` : ''}`;
}

/** Gaveta lateral recolhível (desktop) e folha de tela cheia (celular) do chat contextual TARS (OCE-62). */
export function ChatTars() {
  const [aberto, setAberto] = useState(false);
  const mobile = useMobile();
  const disponiveis = useReferenciasDisponiveis();
  const [estado, setEstado] = useState<EstadoChat | null>(null);
  const [conversas, setConversas] = useState<ConversaChat[]>([]);
  const [conversa, setConversa] = useState<ConversaCompleta | null>(null);
  const [marcadas, setMarcadas] = useState<Map<string, ReferenciaChat>>(new Map());
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const emVoo = useRef(false); // trava síncrona: dois cliques no mesmo instante não geram dois pedidos
  const botao = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const abrirConversa = useCallback(async (id: string) => {
    const c = await json<ConversaCompleta>(await fetch(`${rotasChat.conversas}/${id}`, { cache: 'no-store' }));
    setConversa(c);
    setMarcadas(new Map(c.referenciasAtuais.map(r => [chaveReferencia(r), r])));
  }, []);

  const carregar = useCallback(async () => {
    try {
      setErro('');
      const [e, l] = await Promise.all([
        json<EstadoChat>(await fetch(rotasChat.estado, { cache: 'no-store' })),
        json<{ conversas: ConversaChat[] }>(await fetch(rotasChat.conversas, { cache: 'no-store' })),
      ]);
      setEstado(e); setConversas(l.conversas);
      if (l.conversas[0]) await abrirConversa(l.conversas[0].id);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível abrir o chat.'); }
  }, [abrirConversa]);

  useEffect(() => { if (aberto) campo.current?.focus(); }, [aberto]);
  const alternarGaveta = () => { if (!aberto) void carregar(); setAberto(a => !a); };

  const fechar = useCallback(() => { setAberto(false); botao.current?.focus(); }, []);
  useEffect(() => {
    if (!aberto) return;
    const aoTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', aoTecla);
    return () => document.removeEventListener('keydown', aoTecla);
  }, [aberto, fechar]);

  // Enquanto houver mensagem esperando resposta, lê de volta (só leitura) a cada 4 s; erro de leitura não apaga nada.
  const idConversa = conversa?.id;
  const aguardando = conversa?.mensagensLista.some(m => m.estado === 'enviada') ?? false;
  useEffect(() => {
    if (!aberto || !idConversa || !aguardando) return;
    let ativo = true;
    const ler = async () => {
      try {
        const c = await json<ConversaCompleta>(await enviarJson(`${rotasChat.conversas}/${idConversa}/${rotasChat.sincronizar}`, {}));
        if (ativo) { setConversa(c); setErro(''); }
      } catch (e) { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível ler a resposta.'); }
    };
    const t = setInterval(() => void ler(), INTERVALO_RESPOSTA_MS);
    return () => { ativo = false; clearInterval(t); };
  }, [aberto, idConversa, aguardando]);

  const alternar = (r: ReferenciaChat) => setMarcadas(atual => {
    const novo = new Map(atual); const k = chaveReferencia(r);
    if (novo.has(k)) novo.delete(k); else novo.set(k, r);
    return novo;
  });

  const nova = async () => {
    try {
      const c = await json<ConversaChat>(await enviarJson(rotasChat.conversas, {}));
      setConversas(l => [c, ...l]); await abrirConversa(c.id); setMarcadas(new Map());
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível criar a conversa.'); }
  };

  const aprovar = async (m: MensagemChat) => {
    if (ocupado || emVoo.current) return;
    emVoo.current = true;
    setOcupado(true); setErro('');
    try {
      // Passo 2: a aprovação é do aprovador autenticado no servidor, sobre o hash do rascunho exibido; o botão apenas a solicita.
      const res = await enviarJson(`${rotasChat.conversas}/${m.conversaId}/mensagens/${m.id}/aprovacao`, { hash: m.hash, confirmado: true });
      const corpo = await res.json().catch(() => ({})) as { erro?: string };
      await abrirConversa(m.conversaId);
      if (!res.ok) setErro(corpo.erro ?? 'Não foi possível enviar.');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível enviar.'); } finally { emVoo.current = false; setOcupado(false); }
  };

  const enviar = async () => {
    if (!texto.trim() || ocupado || emVoo.current) return;
    emVoo.current = true;
    setOcupado(true); setErro('');
    try {
      let atual = conversa;
      if (!atual) { const c = await json<ConversaChat>(await enviarJson(rotasChat.conversas, {})); await abrirConversa(c.id); atual = { ...c, mensagensLista: [], referenciasAtuais: [] }; }
      // Só o que está marcado vai no corpo: as demais referências disponíveis nunca são enviadas.
      // Passo 1: só grava o RASCUNHO (nada é enviado). O envio exige a aprovação do passo 2, validada no servidor.
      const res = await enviarJson(`${rotasChat.conversas}/${atual.id}/mensagens`, { texto: texto.trim(), referencias: [...marcadas.values()], operationId: novoId() });
      const corpo = await res.json().catch(() => ({})) as { erro?: string };
      await abrirConversa(atual.id);
      const l = await json<{ conversas: ConversaChat[] }>(await fetch(rotasChat.conversas, { cache: 'no-store' })); setConversas(l.conversas);
      if (!res.ok) setErro(corpo.erro ?? 'Não foi possível enviar.'); else setTexto('');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível enviar.'); } finally { emVoo.current = false; setOcupado(false); }
  };

  const oferecidas = [...disponiveis];
  for (const r of marcadas.values()) if (!oferecidas.some(o => chaveReferencia(o) === chaveReferencia(r))) oferecidas.push(r);

  return (
    <>
      <button ref={botao} type="button" className="chat-tars__alca" aria-expanded={aberto} aria-controls="chat-tars-gaveta" onClick={alternarGaveta}>
        <MessageSquare size={16} aria-hidden /> <span>Chat TARS</span>
      </button>
      {aberto && (
        <aside id="chat-tars-gaveta" className="chat-tars" data-modo={mobile ? 'folha' : 'gaveta'} role={mobile ? 'dialog' : 'complementary'} aria-modal={mobile ? true : undefined} aria-label="Chat contextual TARS">
          <header className="chat-tars__topo">
            <h2>Chat TARS</h2>
            <button type="button" className="chat-tars__nova" onClick={() => void nova()}><Plus size={14} aria-hidden /> Nova conversa</button>
            <button type="button" className="chat-tars__fechar" aria-label="Fechar chat" onClick={fechar}><X size={16} aria-hidden /></button>
          </header>
          {estado && <p className="chat-tars__modo" data-modo-exec={estado.modo}><strong>{estado.modo === 'orca' ? 'Orca Mode' : 'Standalone'}</strong> · {estado.limite}</p>}
          {conversas.length > 1 && (
            <label className="chat-tars__conversas">Conversa
              <select value={conversa?.id ?? ''} onChange={e => void abrirConversa(e.target.value)}>
                {conversas.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select>
            </label>
          )}
          <ol className="chat-tars__mensagens" aria-label="Histórico da conversa" aria-live="polite">
            {(conversa?.mensagensLista ?? []).map(m => (
              <li key={m.id} data-estado={m.estado}>
                <p>{m.texto}</p>
                {m.referencias.length > 0 && <p className="chat-tars__refs">{m.referencias.map(r => `${rotuloTipo[r.tipo]}: ${r.rotulo ?? r.valor}`).join(' · ')}</p>}
                <small>{rotuloEstado(m)}</small>
                {(m.estado === 'aguardando_aprovacao' || m.estado === 'nao_enviada') && (
                  <button type="button" className="chat-tars__aprovar" disabled={ocupado} onClick={() => void aprovar(m)}>{m.estado === 'nao_enviada' ? 'Aprovar de novo' : 'Aprovar e enviar'}</button>
                )}
                {m.respostas.map(r => (
                  <blockquote key={r.id} className="chat-tars__resposta" data-origem={r.origem}>
                    <strong>{r.origem === 'tars' ? 'TARS' : 'CLI direta'}</strong>
                    <p>{r.texto}</p>
                  </blockquote>
                ))}
              </li>
            ))}
            {conversa && conversa.mensagensLista.length === 0 && <li className="chat-tars__vazio">Sem mensagens. Marque as referências e escreva o pedido.</li>}
          </ol>
          <fieldset className="chat-tars__referencias">
            <legend>Referências enviadas ({marcadas.size})</legend>
            {oferecidas.length === 0 && <p className="chat-tars__vazio">Esta tela não oferece referências. Nada além do texto será enviado.</p>}
            {oferecidas.map(r => (
              <label key={chaveReferencia(r)}>
                <input type="checkbox" checked={marcadas.has(chaveReferencia(r))} onChange={() => alternar(r)} />
                <span>{rotuloTipo[r.tipo]}: {r.rotulo ?? r.valor}</span>
              </label>
            ))}
          </fieldset>
          {erro && <p role="alert" className="chat-tars__erro">{erro}</p>}
          <form className="chat-tars__form" onSubmit={e => { e.preventDefault(); void enviar(); }}>
            <label>Mensagem<textarea ref={campo} value={texto} maxLength={1000} onChange={e => setTexto(e.target.value)} placeholder="Pergunte ou peça uma mudança ao TARS" /></label>
            <button type="submit" disabled={!texto.trim() || ocupado}><Send size={14} aria-hidden /> Preparar envio</button>
          </form>
        </aside>
      )}
    </>
  );
}

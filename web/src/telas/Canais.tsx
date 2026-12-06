import { useEffect, useState } from 'react';
import { BibliotecaJardimVertical } from '../componentes/BibliotecaJardimVertical';

type Channel = { id: string; title: string; thumbnail: string | null };
type UploadStatus = { status: string; videoId?: string; error?: string };

const maxUploadBytes = 256_000_000_000;
const initialTitle = 'Jardim Vertical sem Furar a Parede: Dá pra Fazer no Apê Alugado?';
const initialDescription = `Quer montar um jardim vertical no apartamento alugado sem furar a parede? Neste vídeo, a Helena mostra o que você precisa conferir antes de comprar ou posicionar um suporte de piso para o jardim caber na sua rotina sem dor de cabeça.

Comparamos dois formatos reais de referência — uma estante baixa em degraus e uma estante alta de quatro níveis — e passamos por um checklist prático em 4 etapas:
1. O manual de montagem (quando o suporte depende de ancoragem na parede vs. apoio só no piso)
2. O peso real do conjunto depois da rega (planta + terra molhada + vaso + cachepô/bandeja, respeitando limite por prateleira e limite total)
3. O apoio firme e nivelado no piso (sem folga ou balanço)
4. A circulação e a rotina (teste do papelão no chão, abertura de porta, acesso à janela e trajeto da rega)

⚠️ Nota de transparência: este episódio utiliza referências visuais ilustrativas e locução/imagens geradas por IA para demonstrar os critérios de planejamento; sempre confira o manual do fabricante e as regras do seu imóvel antes de montar.

[PENDENTE: inserir URL oficial do Guia Visual mencionado nos CTAs (01:57, 07:05 e 10:23) somente se houver link aprovado pelo Samuel.]

CAPÍTULOS:
00:00 O que o chão tem a ver com isso?
00:35 Helena e a pergunta do episódio
01:09 Estante baixa em degraus vs. estante alta
03:22 O manual vem antes dos vasos
05:10 Conte o peso do vaso depois da rega
07:14 Confira o apoio e caminhe pelo espaço
09:24 A decisão e a ficha do seu canto

CRÉDITOS DE ÁUDIO E MÍDIA:
Trilha: Serene View (Mixkit). Efeitos sonoros: Mixkit.
Trechos de vídeo sob licença Creative Commons Attribution (CC BY):
• PEDRO OSERA - OSERA PLANTAS — https://www.youtube.com/watch?v=3VvUho7vY8A
• Aussie Filipina Simple Living — https://www.youtube.com/watch?v=5Iz9ehyGHy4
• Garden Ideas — https://www.youtube.com/watch?v=aXygkBEFUWA
• Garden Ideas — https://www.youtube.com/watch?v=-ozd9OuvjoM
• plantas florais vivas — https://www.youtube.com/watch?v=hx8H-XWEeeU

#JardimVertical #ApartamentoAlugado #JardimSemFurar #PlantasEmApartamento #JardimVerticalEmCasa`;
const initialTags = [
  'jardim vertical', 'jardim vertical sem furar a parede', 'jardim vertical apartamento alugado',
  'estante de plantas apartamento', 'suporte de piso para plantas', 'plantas em apartamento pequeno',
  'jardim vertical em casa', 'como fazer jardim vertical sem furar', 'decoração apartamento alugado plantas',
  'peso vasos estante plantas',
];

const mensagensOAuth: Record<string, string> = {
  estado: 'A tentativa de conexao expirou ou ja foi usada. Inicie uma nova conexao.',
  cancelado: 'A autorizacao foi cancelada. Voce pode tentar conectar novamente.',
  configuracao: 'A configuracao OAuth mudou. Reinicie o painel e tente novamente.',
  permissao: 'O Google nao concluiu a autorizacao. Confira as credenciais e permissoes OAuth.',
  canal: 'Nao foi possivel ler o canal autorizado. Confira o acesso a conta Google e tente novamente.',
  temporario: 'O painel nao conseguiu concluir a conexao. Confira a configuracao e tente novamente.',
};

function resultadoOAuth() {
  const parametros = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const resultado = parametros.get('youtube');
  if (!resultado) return '';
  if (resultado === 'conectado') return 'Canal conectado.';
  return mensagensOAuth[parametros.get('motivo') ?? ''] ?? mensagensOAuth.temporario!;
}

async function json<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.erro ?? 'Falha na solicitação.');
  return data as T;
}

export function Canais() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [configured, setConfigured] = useState(false);
  const [message, setMessage] = useState(resultadoOAuth);
  const [channel, setChannel] = useState('');
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [tagsText, setTagsText] = useState(initialTags.join(', '));
  const [privacy, setPrivacy] = useState<'private' | 'unlisted'>('unlisted');
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState(false);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [publishVideoId, setPublishVideoId] = useState('');
  const [publishReview, setPublishReview] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishResult, setPublishResult] = useState('');

  const refresh = () => json<{ configured: boolean; channels: Channel[] }>('/api/youtube/channels')
    .then(data => { setConfigured(data.configured); setChannels(data.channels); setChannel(current => current || data.channels[0]?.id || ''); })
    .catch(error => setMessage(error.message));
  useEffect(() => {
    void refresh();
    if (new URLSearchParams(location.hash.split('?')[1] ?? '').has('youtube')) history.replaceState({}, '', `${location.pathname}${location.search}#/canais`);
  }, []);

  async function connect() {
    setMessage('');
    try { const { url } = await json<{ url: string }>('/api/youtube/connect', { method: 'POST', headers: { 'X-Painel': '1', 'Content-Type': 'application/json' }, body: '{}' }); location.assign(url); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function send() {
    if (!file || !channel || file.size > maxUploadBytes) return;
    setBusy(true); setUpload({ status: 'Enviando vídeo ao YouTube…' }); setMessage('');
    try {
      const tags = tagsText.split(',').map(tag => tag.trim()).filter(Boolean);
      const query = new URLSearchParams({ channel, title, description, privacy, confirmed: 'true', tags: JSON.stringify(tags) });
      const result = await json<UploadStatus>(`/api/youtube/upload?${query}`, { method: 'POST', headers: { 'X-Painel': '1', 'Content-Type': file.type }, body: file });
      setUpload(result); setReview(false);
    } catch (error) { setUpload({ status: 'Falhou', error: (error as Error).message }); }
    finally { setBusy(false); }
  }
  async function publishVideo() {
    if (!channel || !publishVideoId.trim()) return;
    setPublishBusy(true); setPublishResult('');
    try {
      const result = await json<{ videoId: string; privacyStatus: string }>('/api/youtube/publish', {
        method: 'POST', headers: { 'X-Painel': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, videoId: publishVideoId.trim(), confirmed: true }),
      });
      setPublishResult(`Vídeo ${result.videoId} agora está ${result.privacyStatus === 'public' ? 'público' : result.privacyStatus}.`);
      setPublishReview(false);
    } catch (error) { setPublishResult((error as Error).message); }
    finally { setPublishBusy(false); }
  }
  const tags = tagsText.split(',').map(tag => tag.trim()).filter(Boolean);
  const tooLarge = Boolean(file && file.size > maxUploadBytes);

  return <section className="tela tela-canais">
    <header className="cabecalho-dia"><h1>Canais do YouTube</h1><p>Conecte canais e prepare vídeos para revisão antes de enviar.</p></header>
    <BibliotecaJardimVertical />
    {!configured && <div className="canais-aviso"><strong>OAuth ainda não configurado.</strong> Configure as credenciais e a chave local conforme <code>docs/youtube-oauth.md</code>. A conexão real fica indisponível até lá.</div>}
    {message && <p role="status" className="canais-mensagem">{message}</p>}
    <section className="canais-bloco"><div className="canais-titulo"><h2>Canais conectados</h2><button className="botao botao-primario" disabled={!configured} onClick={() => void connect()}>Conectar canal Google</button></div>
      {channels.length === 0 ? <p>Nenhum canal conectado ainda.</p> : <ul className="canais-lista">{channels.map(c => <li key={c.id}>{c.thumbnail && <img src={c.thumbnail} alt="" />}<span><strong>{c.title}</strong><small>ID do canal: {c.id}</small></span></li>)}</ul>}
    </section>
    <section className="canais-bloco"><h2>Preparar vídeo EP02</h2><label>Canal<select value={channel} onChange={e => setChannel(e.target.value)} disabled={!channels.length}>{channels.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>Título<input maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>Descrição<textarea maxLength={5000} rows={14} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label>Tags (separadas por vírgula)<textarea rows={4} value={tagsText} onChange={e => setTagsText(e.target.value)} /></label>
      <label>Categoria<input value="Howto & Style (Como fazer e estilo) - 26" readOnly /></label>
      <label>Idioma do título/descrição<input value="Português (Brasil) - pt-BR" readOnly /></label>
      <label>Idioma do áudio<input value="Português (Brasil) - pt-BR" readOnly /></label>
      <label>Conteúdo para crianças<input value="Não - selfDeclaredMadeForKids: false" readOnly /></label>
      <label>Conteúdo alterado ou sintético<input value="Sim - containsSyntheticMedia: true" readOnly /></label>
      <label>Visibilidade<select value={privacy} onChange={e => setPrivacy(e.target.value as 'private' | 'unlisted')}><option value="unlisted">Não listado (padrão)</option><option value="private">Privado</option></select></label>
      <label>Arquivo de vídeo<input type="file" accept="video/mp4,video/quicktime,video/webm,video/mpeg" onChange={e => setFile(e.target.files?.[0] ?? null)} /><small>MP4, MOV, WebM ou MPEG; até 256 GB (limite da API do YouTube). A duração máxima de 12 horas também é aplicada pelo YouTube.</small></label>
      {tooLarge && <p role="alert">Este arquivo excede o limite de 256 GB da API do YouTube.</p>}
      <button className="botao botao-secundario" disabled={!file || !channel || !title.trim() || tooLarge || busy} onClick={() => setReview(true)}>Revisar antes de enviar</button>
      {review && <div className="canais-revisao" role="alert"><h3>Confirme os metadados e o envio</h3><p><strong>{title}</strong> · {file?.name} · {file ? (file.size / 1024 / 1024).toFixed(2) : '0'} MiB · {privacy === 'private' ? 'Privado' : 'Não listado'} · {channels.find(c => c.id === channel)?.title}</p><p>Categoria: Howto & Style (26) · Idioma do título/descrição: pt-BR · Idioma do áudio: pt-BR · Crianças: não · Conteúdo sintético: sim</p><p>Tags: {tags.join(', ')}</p><details open><summary>Descrição completa</summary><pre>{description}</pre></details><p>O envio só começa depois desta confirmação. O vídeo será enviado por blocos resumíveis e não será agendado nem publicado como público.</p><button className="botao botao-primario" disabled={busy || tooLarge} onClick={() => void send()}>{busy ? 'Enviando…' : 'Confirmar e enviar vídeo'}</button> <button className="botao botao-fantasma" disabled={busy} onClick={() => setReview(false)}>Voltar à edição</button></div>}
      {upload && <p role="status" className="canais-mensagem">Status: {upload.status} {upload.videoId && `· ID do vídeo: ${upload.videoId}`} {upload.error && `· ${upload.error}`}</p>}
    </section>
    <section className="canais-bloco"><h2>Publicar vídeo existente</h2>
      <p>Use apenas para tornar público, imediatamente e sem agendamento, um vídeo específico já enviado como não listado. Nenhum outro campo (título, descrição, tags, categoria, idioma ou arquivo) é alterado.</p>
      <label>Canal<select value={channel} onChange={e => setChannel(e.target.value)} disabled={!channels.length}><option value="">Selecione um canal</option>{channels.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>ID do vídeo no YouTube<input value={publishVideoId} onChange={e => setPublishVideoId(e.target.value)} placeholder="ex.: I-nb3Dqsr14" /></label>
      <button className="botao botao-secundario" disabled={!channel || !publishVideoId.trim() || publishBusy} onClick={() => setPublishReview(true)}>Revisar antes de tornar público</button>
      {publishReview && <div className="canais-revisao" role="alert"><h3>Confirme a mudança de visibilidade</h3>
        <p>O vídeo <strong>{publishVideoId.trim()}</strong> do canal <strong>{channels.find(c => c.id === channel)?.title}</strong> passará de não listado para <strong>Público</strong> imediatamente, sem data agendada.</p>
        <p>O servidor verifica que o vídeo pertence ao canal selecionado antes de alterar a visibilidade; nenhum outro metadado é tocado.</p>
        <button className="botao botao-primario" disabled={publishBusy} onClick={() => void publishVideo()}>{publishBusy ? 'Publicando…' : 'Confirmar: tornar público agora'}</button> <button className="botao botao-fantasma" disabled={publishBusy} onClick={() => setPublishReview(false)}>Cancelar</button>
      </div>}
      {publishResult && <p role="status" className="canais-mensagem">{publishResult}</p>}
    </section>
    <p className="canais-nota">Este fluxo começa como não listado. Confira o vídeo no YouTube Studio; não há agendamento nem publicação automática.</p>
  </section>;
}

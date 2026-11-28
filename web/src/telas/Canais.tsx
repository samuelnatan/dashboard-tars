import { useEffect, useState } from 'react';

type Channel = { id: string; title: string; thumbnail: string | null };
type UploadStatus = { status: string; videoId?: string; error?: string };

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
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<'private' | 'unlisted'>('private');
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState(false);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => json<{ configured: boolean; channels: Channel[] }>('/api/youtube/channels')
    .then(data => { setConfigured(data.configured); setChannels(data.channels); setChannel(current => current || data.channels[0]?.id || ''); })
    .catch(error => setMessage(error.message));
  useEffect(() => {
    void refresh();
    if (new URLSearchParams(location.hash.split('?')[1] ?? '').has('youtube')) {
      history.replaceState({}, '', `${location.pathname}${location.search}#/canais`);
    }
  }, []);

  async function connect() {
    setMessage('');
    try { const { url } = await json<{ url: string }>('/api/youtube/connect', { method: 'POST', headers: { 'X-Painel': '1', 'Content-Type': 'application/json' }, body: '{}' }); location.assign(url); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function send() {
    if (!file || !channel) return;
    setBusy(true); setUpload({ status: 'Enviando vídeo ao YouTube…' }); setMessage('');
    try {
      const query = new URLSearchParams({ channel, title, description, privacy, confirmed: 'true' });
      const result = await json<UploadStatus>(`/api/youtube/upload?${query}`, { method: 'POST', headers: { 'X-Painel': '1', 'Content-Type': file.type }, body: file });
      setUpload(result); setReview(false);
    } catch (error) { setUpload({ status: 'Falhou', error: (error as Error).message }); }
    finally { setBusy(false); }
  }
  return <section className="tela tela-canais">
    <header className="cabecalho-dia"><h1>Canais do YouTube</h1><p>Conecte canais e prepare vídeos para revisão antes de enviar.</p></header>
    {!configured && <div className="canais-aviso"><strong>OAuth ainda não configurado.</strong> Configure as credenciais e a chave local conforme <code>docs/youtube-oauth.md</code>. A conexão real fica indisponível até lá.</div>}
    {message && <p role="status" className="canais-mensagem">{message}</p>}
    <section className="canais-bloco"><div className="canais-titulo"><h2>Canais conectados</h2><button className="botao botao-primario" disabled={!configured} onClick={() => void connect()}>Conectar canal Google</button></div>
      {channels.length === 0 ? <p>Nenhum canal conectado ainda.</p> : <ul className="canais-lista">{channels.map(c => <li key={c.id}>{c.thumbnail && <img src={c.thumbnail} alt="" />}<span><strong>{c.title}</strong><small>ID do canal: {c.id}</small></span></li>)}</ul>}
    </section>
    <section className="canais-bloco"><h2>Preparar vídeo</h2><label>Canal<select value={channel} onChange={e => setChannel(e.target.value)} disabled={!channels.length}>{channels.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>Título<input maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>Descrição<textarea maxLength={5000} rows={4} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label>Visibilidade<select value={privacy} onChange={e => setPrivacy(e.target.value as 'private' | 'unlisted')}><option value="private">Privado (padrão)</option><option value="unlisted">Não listado</option></select></label>
      <label>Arquivo de vídeo<input type="file" accept="video/mp4,video/quicktime,video/webm,video/mpeg" onChange={e => setFile(e.target.files?.[0] ?? null)} /><small>MP4, MOV, WebM ou MPEG; até 256 MB.</small></label>
      <button className="botao botao-secundario" disabled={!file || !channel || !title.trim()} onClick={() => setReview(true)}>Revisar antes de enviar</button>
      {review && <div className="canais-revisao" role="alert"><h3>Confirme o envio</h3><p><strong>{title}</strong> · {file?.name} · {privacy === 'private' ? 'Privado' : 'Não listado'} · {channels.find(c => c.id === channel)?.title}</p><p>O vídeo será enviado ao YouTube somente depois desta confirmação.</p><button className="botao botao-primario" disabled={busy} onClick={() => void send()}>{busy ? 'Enviando…' : 'Confirmar e enviar vídeo'}</button> <button className="botao botao-fantasma" disabled={busy} onClick={() => setReview(false)}>Voltar à edição</button></div>}
      {upload && <p role="status" className="canais-mensagem">Status: {upload.status} {upload.videoId && `· ID do vídeo: ${upload.videoId}`} {upload.error && `· ${upload.error}`}</p>}
    </section>
    <p className="canais-nota">Este fluxo não publica automaticamente. O envio inicia como privado; depois, confira o vídeo no YouTube Studio e publique por lá quando estiver pronto.</p>
  </section>;
}

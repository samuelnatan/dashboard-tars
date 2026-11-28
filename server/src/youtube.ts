import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const apiUrl = 'https://www.googleapis.com/youtube/v3';
const scopes = ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.upload'];
type Token = { access_token: string; refresh_token?: string; expires_in?: number };
type ChannelRow = { id: string; title: string; thumbnail: string | null; refresh: string; expiry: number };

export type YouTubeCallbackFailure = 'estado' | 'cancelado' | 'configuracao' | 'permissao' | 'canal' | 'temporario';

export class YouTubeCallbackError extends Error {
  constructor(readonly category: YouTubeCallbackFailure) {
    super('Não foi possível concluir a conexão do YouTube.');
  }
}

export function youtubeCallbackRedirect(error?: unknown) {
  const target = new URL('http://127.0.0.1:4411/');
  if (error === undefined) {
    target.hash = '/canais?youtube=conectado';
  } else {
    const category = error instanceof YouTubeCallbackError ? error.category : 'temporario';
    target.hash = `/canais?youtube=erro&motivo=${category}`;
  }
  return target.pathname + target.hash;
}

export class YouTube {
  private readonly uploads = new Map<string, { status: string; channel: string; title: string; videoId?: string; error?: string }>();
  private readonly key: Buffer | null;
  constructor(private readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS youtube_channels (id TEXT PRIMARY KEY, title TEXT NOT NULL, thumbnail TEXT, refresh TEXT NOT NULL, expiry INTEGER NOT NULL)`);
    db.exec('CREATE TABLE IF NOT EXISTS youtube_oauth_states (state TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    const raw = process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;
    this.key = raw ? Buffer.from(raw, 'base64') : null;
  }
  get configured() { return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && this.key?.length === 32); }
  private encrypt(value: string) {
    if (!this.key || this.key.length !== 32) throw new Error('Configure YOUTUBE_TOKEN_ENCRYPTION_KEY como uma chave base64 de 32 bytes.');
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  private decrypt(value: string) {
    if (!this.key || this.key.length !== 32) throw new Error('Chave local de criptografia indisponível.');
    const data = Buffer.from(value, 'base64'), decipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  }
  list() {
    return (this.db.prepare('SELECT id, title, thumbnail FROM youtube_channels ORDER BY title').all() as { id: string; title: string; thumbnail: string | null }[])
      .map(c => ({ ...c }));
  }
  start() {
    if (!this.configured) throw new Error('YouTube OAuth ainda não está configurado. Siga docs/youtube-oauth.md.');
    const state = randomBytes(32).toString('hex');
    this.db.prepare('DELETE FROM youtube_oauth_states WHERE expires < ?').run(Date.now());
    this.db.prepare('INSERT INTO youtube_oauth_states(state, expires) VALUES (?, ?)').run(state, Date.now() + 10 * 60_000);
    const url = new URL(authUrl);
    url.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: this.redirectUri(), response_type: 'code', scope: scopes.join(' '), access_type: 'offline', prompt: 'consent', state }).toString();
    return url.toString();
  }
  private redirectUri() { return process.env.GOOGLE_REDIRECT_URI || 'http://127.0.0.1:4411/api/youtube/callback'; }
  async callback(code: string, state: string, providerError = '') {
    const consumed = this.db.prepare('DELETE FROM youtube_oauth_states WHERE state = ? RETURNING expires').get(state) as { expires: number } | undefined;
    if (!consumed || consumed.expires < Date.now()) throw new YouTubeCallbackError('estado');
    if (providerError || !code) throw new YouTubeCallbackError('cancelado');
    if (!this.configured) throw new YouTubeCallbackError('configuracao');
    let token: Token;
    try {
      token = await this.exchange(new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: this.redirectUri(), grant_type: 'authorization_code' })) as Token;
    } catch {
      throw new YouTubeCallbackError('permissao');
    }
    if (!token.refresh_token) throw new YouTubeCallbackError('permissao');
    let profile: any;
    try {
      profile = await this.youtubeGet('channels?part=snippet&mine=true', token.access_token);
    } catch {
      throw new YouTubeCallbackError('canal');
    }
    try {
      for (const item of profile.items ?? []) {
        const s = item.snippet;
        this.db.prepare('INSERT INTO youtube_channels(id,title,thumbnail,refresh,expiry) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,thumbnail=excluded.thumbnail,refresh=excluded.refresh,expiry=excluded.expiry')
          .run(item.id, s.title, s.thumbnails?.default?.url ?? null, this.encrypt(token.refresh_token), Date.now() + (token.expires_in ?? 3600) * 1000);
      }
    } catch {
      throw new YouTubeCallbackError('temporario');
    }
  }
  private async exchange(body: URLSearchParams) {
    const response = await fetch(tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    if (!response.ok) throw new Error('Google OAuth falhou. Confira a configuração e tente novamente.');
    return response.json() as Promise<Token>;
  }
  private async accessToken(channelId: string) {
    const row = this.db.prepare('SELECT * FROM youtube_channels WHERE id=?').get(channelId) as ChannelRow | undefined;
    if (!row) throw new Error('Canal conectado não encontrado.');
    const token = await this.exchange(new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: this.decrypt(row.refresh), grant_type: 'refresh_token' }));
    return (token as Token).access_token;
  }
  private async youtubeGet(path: string, accessToken: string) {
    const response = await fetch(`${apiUrl}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw new Error('Não foi possível ler a identidade do canal no YouTube.');
    return response.json() as Promise<any>;
  }
  async upload(channelId: string, title: string, description: string, privacy: 'private' | 'unlisted', bytes: Buffer, mime: string) {
    if (!title.trim() || title.length > 100 || description.length > 5000 || !['video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg'].includes(mime)) throw new Error('Confira título, descrição e formato do vídeo.');
    if (!bytes.length || bytes.length > 256 * 1024 * 1024) throw new Error('O vídeo deve ter até 256 MB.');
    const id = randomBytes(12).toString('hex');
    this.uploads.set(id, { status: 'Enviando', channel: channelId, title });
    try {
      const access = await this.accessToken(channelId);
      const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(bytes.length), 'X-Upload-Content-Type': mime }, body: JSON.stringify({ snippet: { title, description }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: false } }) });
      if (!init.ok) throw new Error('YouTube recusou a preparação do upload. Confira as permissões do projeto Google.');
      const url = init.headers.get('location'); if (!url || new URL(url).hostname !== 'www.googleapis.com') throw new Error('URL de upload do YouTube inválida.');
      const payload = new Uint8Array(bytes.byteLength); payload.set(bytes);
      const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': mime, 'Content-Length': String(bytes.length) }, body: payload });
      if (!result.ok) throw new Error('O envio ao YouTube falhou. Confira o status do canal e tente novamente.');
      const video = await result.json() as { id: string };
      this.uploads.set(id, { status: 'Concluído', channel: channelId, title, videoId: video.id });
    } catch (e) {
      this.uploads.set(id, { status: 'Falhou', channel: channelId, title, error: e instanceof Error ? e.message : 'Falha no upload.' });
      throw e;
    }
    return { id, ...this.uploads.get(id) };
  }
  status(id: string) { return this.uploads.get(id) ?? null; }
}

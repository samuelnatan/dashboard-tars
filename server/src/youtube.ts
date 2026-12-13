import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const apiUrl = 'https://www.googleapis.com/youtube/v3';
const scopes = ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.force-ssl'];
type Token = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
type ChannelRow = { id: string; title: string; thumbnail: string | null; refresh: string; expiry: number };

function normalizeMime(raw: string) {
  return raw.split(';')[0]?.trim().toLowerCase() ?? '';
}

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
    return await this.exchange(new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: this.decrypt(row.refresh), grant_type: 'refresh_token' })) as Token;
  }
  /** Token de acesso de curta duração para leituras (Channel Intelligence). Nunca sai do servidor; devolve também os escopos já autorizados. */
  async tokenDeLeitura(channelId: string): Promise<{ accessToken: string; escopos: string[] }> {
    const t = await this.accessToken(channelId);
    return { accessToken: t.access_token, escopos: (t.scope ?? '').split(' ').filter(Boolean) };
  }
  private async youtubeGet(path: string, accessToken: string) {
    const response = await fetch(`${apiUrl}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw new Error('Não foi possível ler a identidade do canal no YouTube.');
    return response.json() as Promise<any>;
  }
  async upload(channelId: string, title: string, description: string, privacy: 'private' | 'unlisted', bytes: AsyncIterable<Uint8Array>, size: number, rawMime: string, tags: string[]) {
    const maxUploadBytes = 256_000_000_000;
    const uploadChunkBytes = 8 * 1024 * 1024;
    const fetchTimeoutMs = 120_000;
    const maxAttemptsWithoutProgress = 4;
    const mime = normalizeMime(rawMime);
    if (!channelId || !title.trim() || title.length > 100 || description.length > 5000 || tags.length > 500 || tags.some(tag => !tag.trim() || tag.length > 100) || tags.join('').length > 500 || !['video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg'].includes(mime)) throw new Error('Confira canal, título, descrição, tags e formato do vídeo.');
    if (!Number.isSafeInteger(size) || size < 1 || size > maxUploadBytes) throw new Error('O vídeo deve ter até 256 GB, limite máximo da API do YouTube.');
    const id = randomBytes(12).toString('hex');
    this.uploads.set(id, { status: 'Enviando', channel: channelId, title });
    try {
      let access = '';
      let accessExpiresAt = 0;
      const refreshAccess = async () => {
        const token = await this.accessToken(channelId);
        access = token.access_token;
        accessExpiresAt = Date.now() + Math.max((token.expires_in ?? 3600) - 60, 30) * 1000;
        return access;
      };
      const ensureAccess = async () => (Date.now() >= accessExpiresAt ? refreshAccess() : access);
      await refreshAccess();
      const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { Authorization: `Bearer ${await ensureAccess()}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': mime }, body: JSON.stringify({ snippet: { title, description, tags, categoryId: '26', defaultLanguage: 'pt-BR', defaultAudioLanguage: 'pt-BR' }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: true } }), signal: AbortSignal.timeout(fetchTimeoutMs) });
      if (!init.ok) throw new Error('O YouTube recusou a preparação do upload. Confira as permissões do projeto Google.');
      const location = init.headers.get('location');
      if (!location) throw new Error('URL de upload do YouTube inválida.');
      const sessionUrl = new URL(location);
      if (sessionUrl.protocol !== 'https:' || sessionUrl.hostname !== 'www.googleapis.com') throw new Error('URL de upload do YouTube inválida.');
      let offset = 0;
      let parts: Buffer[] = [];
      let pendingBytes = 0;
      let video: { id: string } | null = null;
      const backoff = (n: number) => new Promise(resolve => setTimeout(resolve, 500 * 2 ** n));
      // Ausência do cabeçalho Range não significa offset 0: o YouTube só o omite quando nenhum byte foi
      // confirmado; tratar isso como "desconhecido" evita reenviar como se o progresso real fosse zero.
      const acceptedOffset = (range: string | null): number | null => {
        if (!range) return null;
        const match = range.match(/bytes=0-(\d+)/);
        return match ? Number(match[1]) + 1 : null;
      };
      const queryStatus = async (): Promise<{ done: true; video: { id: string } } | { done: false; accepted: number | null }> => {
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await fetch(sessionUrl, { method: 'PUT', headers: { Authorization: `Bearer ${await ensureAccess()}`, 'Content-Length': '0', 'Content-Range': `bytes */${size}` }, redirect: 'manual', signal: AbortSignal.timeout(fetchTimeoutMs) });
          if (response.status === 200 || response.status === 201) return { done: true, video: await response.json() as { id: string } };
          if (response.status === 401) { await refreshAccess(); continue; }
          if (response.status !== 308) throw new Error('Não foi possível retomar o upload resumível.');
          return { done: false, accepted: acceptedOffset(response.headers.get('range')) };
        }
        throw new Error('Não foi possível retomar o upload resumível.');
      };
      const completedUpload = async () => {
        for (let attempt = 0; attempt < maxAttemptsWithoutProgress; attempt++) {
          try {
            const response = await fetch(sessionUrl, { method: 'PUT', headers: { Authorization: `Bearer ${await ensureAccess()}`, 'Content-Length': '0', 'Content-Range': `bytes */${size}` }, redirect: 'manual', signal: AbortSignal.timeout(fetchTimeoutMs) });
            if (response.status === 200 || response.status === 201) return await response.json() as { id: string };
            if (response.status === 401) { await refreshAccess(); continue; }
            if (response.status !== 308) break;
          } catch {
            if (attempt === maxAttemptsWithoutProgress - 1) break;
          }
          await backoff(attempt + 1);
        }
        throw new Error('O YouTube não confirmou a conclusão do upload.');
      };
      const sendChunk = async (chunkInput: Buffer, startInput: number, end: number) => {
        let chunk = chunkInput;
        let start = startInput;
        let failures = 0;
        while (true) {
          if (failures >= maxAttemptsWithoutProgress) throw new Error('O YouTube não confirmou o bloco enviado.');
          let accepted: number | null | 'done' = null;
          let doneVideo: { id: string } | null = null;
          try {
            const response = await fetch(sessionUrl, { method: 'PUT', headers: { Authorization: `Bearer ${await ensureAccess()}`, 'Content-Type': mime, 'Content-Length': String(chunk.length), 'Content-Range': `bytes ${start}-${end}/${size}` }, body: new Uint8Array(chunk), redirect: 'manual', signal: AbortSignal.timeout(fetchTimeoutMs) });
            if (response.status === 401) { await refreshAccess(); failures++; await backoff(failures); continue; }
            if (response.status === 308) accepted = acceptedOffset(response.headers.get('range'));
            else if ((response.status === 200 || response.status === 201) && end === size - 1) { doneVideo = await response.json() as { id: string }; accepted = 'done'; }
            else { failures++; await backoff(failures); continue; }
          } catch {
            failures++;
            if (failures >= maxAttemptsWithoutProgress) throw new Error('O YouTube não confirmou o bloco enviado.');
            await backoff(failures);
            const status = await queryStatus().catch(() => null);
            if (!status) continue;
            if (status.done) { accepted = 'done'; doneVideo = status.video; }
            else accepted = status.accepted;
          }
          if (accepted === 'done') return doneVideo as { id: string };
          if (accepted === null) {
            // Nenhum avanço real dentro deste bloco ainda: trata como "zero confirmado" e tenta de novo.
            if (start === startInput) { failures++; await backoff(failures); continue; }
            // Já havia progresso registrado mid-bloco; um Range ausente agora é inconsistente, não zero.
            throw new Error('O YouTube informou uma posição de retomada inválida.');
          }
          if (!Number.isSafeInteger(accepted) || accepted < start || accepted > end + 1) throw new Error('O YouTube informou uma posição de retomada inválida.');
          if (accepted === end + 1) return end === size - 1 ? await completedUpload() : null;
          if (accepted > start) { chunk = chunk.subarray(accepted - start); start = accepted; continue; }
          failures++; await backoff(failures);
        }
      };
      for await (const incoming of bytes) {
        const part = Buffer.from(incoming);
        if (offset + pendingBytes + part.length > size) throw new Error('O tamanho recebido é maior que o arquivo informado.');
        parts.push(part); pendingBytes += part.length;
        while (pendingBytes >= uploadChunkBytes) {
          const blocks: Buffer[] = []; let remaining = uploadChunkBytes;
          while (remaining > 0) {
            const head = parts[0]!;
            if (head.length <= remaining) { blocks.push(head); parts.shift(); remaining -= head.length; }
            else { blocks.push(head.subarray(0, remaining)); parts[0] = head.subarray(remaining); remaining = 0; }
          }
          const chunk = Buffer.concat(blocks, uploadChunkBytes); pendingBytes -= uploadChunkBytes;
          video = await sendChunk(chunk, offset, offset + chunk.length - 1);
          offset += chunk.length;
        }
      }
      if (offset + pendingBytes !== size) throw new Error('O arquivo recebido foi interrompido antes do tamanho informado.');
      if (pendingBytes) {
        const finalChunk = Buffer.concat(parts, pendingBytes);
        video = await sendChunk(finalChunk, offset, size - 1);
        offset += finalChunk.length;
      }
      if (!video || offset !== size || typeof video.id !== 'string') throw new Error('O YouTube não confirmou a conclusão do upload.');
      this.uploads.set(id, { status: 'Concluído', channel: channelId, title, videoId: video.id });
    } catch (e) {
      this.uploads.set(id, { status: 'Falhou', channel: channelId, title, error: e instanceof Error ? e.message : 'Falha no upload.' });
      throw e;
    }
    return { id, ...this.uploads.get(id) };
  }
  status(id: string) { return this.uploads.get(id) ?? null; }
  async publish(channelId: string, videoId: string) {
    if (!channelId || !/^[\w-]{8,24}$/.test(videoId)) throw new Error('Confira o canal e o identificador do vídeo.');
    const access = (await this.accessToken(channelId)).access_token;
    let lookup: any;
    try {
      lookup = await this.youtubeGet(`videos?part=snippet,status&id=${encodeURIComponent(videoId)}`, access);
    } catch {
      throw new Error('Não foi possível consultar o vídeo no YouTube.');
    }
    const item = lookup.items?.[0];
    if (!item) throw new Error('Vídeo não encontrado ou sem permissão de acesso.');
    if (item.snippet?.channelId !== channelId) throw new Error('O vídeo não pertence ao canal selecionado.');
    if (item.status?.privacyStatus === 'public') return { videoId, privacyStatus: 'public' as const };
    const status = { ...item.status, privacyStatus: 'public' };
    delete status.publishAt;
    const response = await fetch(`${apiUrl}/videos?part=status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ id: videoId, status }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error('O YouTube recusou a alteração de visibilidade do vídeo.');
    const updated = await response.json() as { id: string; status?: { privacyStatus?: string } };
    return { videoId: updated.id, privacyStatus: updated.status?.privacyStatus ?? 'public' };
  }
}

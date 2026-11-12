import { WorkError } from './contracts.ts';
import type { ConnectionInfo } from './contracts.ts';

/** Operator configuration only; renderer cannot choose destinations or read credentials. */
export class EnterpriseConnection {
  private url: URL | null;
  private token: string | undefined;
  private fetcher: typeof fetch;
  constructor(endpoint: string | undefined, token: string | undefined, fetcher: typeof fetch = fetch) {
    this.token = token; this.fetcher = fetcher;
    this.url = endpoint ? new URL(endpoint) : null;
    if (this.url && (this.url.username || this.url.password || this.url.search || this.url.hash || this.url.pathname !== '/' ||
      (this.url.protocol !== 'https:' && !(this.url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(this.url.hostname))))) throw new WorkError('INVALID_SERVER');
  }
  info(): ConnectionInfo { return { configured: !!(this.url && this.token), origin: this.url?.origin ?? null } }
  async request(method: string, path: string, body?: unknown): Promise<unknown> {
    if (!this.info().configured || !this.url) throw new WorkError('SERVER_NOT_CONNECTED');
    if (!/^\/v1\/(session|research(?:\/[a-f0-9-]+(?:\/review)?)?)$/.test(path)) throw new WorkError('INVALID_PATH');
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.url), { method, redirect: 'error', signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch { throw new WorkError('SERVER_UNAVAILABLE') }
    if (!response.ok) throw new WorkError(response.status === 401 ? 'AUTH_EXPIRED' : response.status === 403 || response.status === 404 ? 'ACCESS_DENIED' : response.status === 409 ? 'DRAFT_CONFLICT' : 'SERVER_UNAVAILABLE');
    const text = await response.text();
    if (text.length > 2_000_000) throw new WorkError('RESPONSE_TOO_LARGE');
    try { return JSON.parse(text) } catch { throw new WorkError('SERVER_UNAVAILABLE') }
  }
}

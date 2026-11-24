import { request } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
/** Deployment-owned origin pin. TLS still verifies the public gateway hostname. */
export function cloudGatewayFetch(originAddress?: string): typeof fetch {
    if (!originAddress) return fetch;
    if (isIP(originAddress) !== 4) throw new Error('INVALID_GATEWAY_ORIGIN');
    return async (input, init = {}) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        if (url.origin !== 'https://gateway.joyhouse.chat' || (!url.pathname.startsWith('/v1/') && url.pathname !== '/api/usage/token/') || url.username || url.password) throw new Error('INVALID_GATEWAY_ORIGIN');
        if (init.body !== undefined && init.body !== null && typeof init.body !== 'string') throw new Error('INVALID_GATEWAY_REQUEST');
        return new Promise<Response>((resolve, reject) => {
            const headers = Object.fromEntries(new Headers(init.headers).entries());
            const req = request(url, {
                method: init.method ?? 'GET', headers, servername: url.hostname,
                ...(init.signal ? {signal: init.signal} : {}),
                lookup: (_hostname, options, callback) => {
                    const cb = callback as (...args: unknown[]) => void;
                    if (options.all) cb(null, [{address:originAddress,family:4}]); else cb(null, originAddress, 4);
                },
            }, response => {
                const resultHeaders = new Headers();
                for (let i = 0; i < response.rawHeaders.length; i += 2) resultHeaders.append(response.rawHeaders[i]!, response.rawHeaders[i+1]!);
                const body = init.method === 'HEAD' || [204,304].includes(response.statusCode ?? 0) ? null : Readable.toWeb(response) as ReadableStream<Uint8Array>;
                resolve(new Response(body, {status:response.statusCode ?? 502, headers:resultHeaders}));
            });
            req.on('error', reject);
            // No redirect is followed here; credentials cannot cross origins.
            req.end(init.body ?? undefined);
        });
    };
}

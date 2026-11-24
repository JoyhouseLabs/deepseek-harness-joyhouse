import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { fail } from './contracts.ts';
const blocked = new BlockList();
for (const [ip, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const)
    blocked.addSubnet(ip, prefix, 'ipv4');
export async function downloadMedia(value: string, signal: AbortSignal): Promise<Buffer> { const url = new URL(value); if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443')
    fail('INVALID_MEDIA_URL'); const host = url.hostname.replace(/^\[|\]$/g, ''); if (isIP(host) === 6)
    fail('INVALID_MEDIA_URL'); const addresses = await lookup(host, { all: true, family: 4 }); if (!addresses.length || addresses.some(a => blocked.check(a.address, 'ipv4')))
    fail('INVALID_MEDIA_URL'); return new Promise((resolve, reject) => { const req = request(url, { signal, lookup: (_host, options, callback) => { const cb = callback as (...args: unknown[]) => void; if (options.all)
        cb(null, addresses);
    else
        cb(null, addresses[0]!.address, 4); } }, res => { if (res.statusCode !== 200) {
    res.resume();
    reject(new Error('MEDIA_DOWNLOAD_FAILED'));
    return;
} let bytes = 0; const chunks: Buffer[] = []; res.on('data', (b: Buffer) => { bytes += b.length; if (bytes > 100 * 1024 * 1024)
    req.destroy(new Error('MEDIA_LIMIT'));
else
    chunks.push(b); }); res.on('error', reject); res.on('end', () => resolve(Buffer.concat(chunks))); }); req.setTimeout(30000, () => req.destroy(new Error('MEDIA_TIMEOUT'))); req.on('error', reject); req.end(); }); }

/** Only this fixed, authenticated gateway endpoint receives the gateway key. */
export async function downloadGatewayVideo(baseUrl: string, taskId: string, apiKey: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<Buffer> {
    if (!/^[A-Za-z0-9._:-]{1,256}$/.test(taskId)) fail('INVALID_MEDIA_URL');
    const url = new URL(`${baseUrl}/videos/${encodeURIComponent(taskId)}/content`);
    if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname)))) fail('INVALID_MEDIA_URL');
    const response = await fetcher(url, {headers:{Authorization:`Bearer ${apiKey}`}, redirect:'manual', signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
    if ([301,302,303,307,308].includes(response.status)) {
        const location=response.headers.get('location');await response.body?.cancel();
        if (!location) fail('MEDIA_DOWNLOAD_FAILED');
        // Signed asset URLs are downloaded separately without the gateway credential.
        return downloadMedia(new URL(location,url).href,signal);
    }
    if (!response.ok || !response.body) { await response.body?.cancel(); fail('MEDIA_DOWNLOAD_FAILED'); }
    const reader=response.body.getReader(),chunks:Buffer[]=[];let bytes=0;
    try { for (;;) { const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>100*1024*1024)fail('MEDIA_LIMIT');chunks.push(Buffer.from(value)); }return Buffer.concat(chunks); }
    finally { await reader.cancel(); }
}

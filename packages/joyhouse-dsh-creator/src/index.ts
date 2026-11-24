import type { Context } from '@deepseek-ai/cordis';
import { clientRequestSchema } from '@deepseek-ai/dsh-client-connection';
import type {} from '@deepseek-ai/dsh-host-webserver';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { dshHomePath } from '@deepseek-ai/dsh-home-paths';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { ProductionService } from './media.ts';
import { CreatorStore } from './store.ts';
import { CreatorService } from './service.ts';
import { StudioError } from './contracts.ts';
import type { ModelOption } from './contracts.ts';
import { ACCOUNT_MEDIA_GRANT, accountMediaReference } from './media-gateway.ts';
export const name = 'joyhouse-creator';
export const inject = ['connection', 'llm', 'webServer'];
export function apply(ctx: Context): void {
    // 本插件的私有资料只允许本地运行时访问，不向局域网部署开放。
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(ctx.webServer.host)
        || ctx.connection.allowsRemoteAuthorities)
        throw new Error('CREATOR_LOOPBACK_REQUIRED');
    const store = new CreatorStore(dshHomePath('joyhouse', 'creator', 'creator.sqlite'));
    const accountManaged = process.env.JOYHOUSE_LIFEOS_MANAGED_MEDIA === '1';
    const refFor = (id?: string) => credentialRef(id && accountManaged && accountMediaReference.test(id) ? id
        : id === 'cloud' ? 'JOYHOUSE_CREATOR_CLOUD_API_KEY' : id ? `JOYHOUSE_CREATOR_GATEWAY_${id.replaceAll('-', '_')}` : 'JOYHOUSE_CREATOR_AIAI_API_KEY');
    const production = new ProductionService(store, dshHomePath('joyhouse', 'creator', 'media'), {
        ...(accountManaged ? { async accountGrant() { return (await ctx.get('credentials')?.resolve(credentialRef(ACCOUNT_MEDIA_GRANT)))?.value; } } : {}),
        async read(id) { return (await ctx.get('credentials')?.resolve(refFor(id)))?.value; },
        async write(value, id) { const credentials = ctx.get('credentials'); if (!credentials)
            throw new StudioError('CREDENTIALS_UNAVAILABLE'); await credentials.set(refFor(id), value); },
    });
    const service = new CreatorService(store, {
        async models() {
            const options: ModelOption[] = [];
            for (const p of ctx.llm.listProviders()) {
                try {
                    for (const m of await ctx.llm.listModels(p.id))
                        options.push({ provider: p.id, providerName: p.name, model: m.id, name: m.name ?? m.id });
                }
                catch { /* 单个模型目录失效不阻止本地写作。 */ }
            }
            return options;
        },
        stream(provider, model, prompt, system, signal) { return ctx.llm.stream({ provider, model, system, messages: [createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: prompt }] })], tools: [], maxTokens: 6000, signal }); },
    }, production);
    ctx.effect(() => () => service.dispose(), 'creator: private store and model tasks');
    const handle = async (method: string, payload: unknown, signal: AbortSignal) => {
        try {
            return { ok: true, value: await service.call(method, payload, signal) };
        }
        catch (error) {
            return { ok: false, error: { code: 'internal', message: error instanceof StudioError ? error.message : 'CREATOR_UNAVAILABLE', details: {} } };
        }
    };
    ctx.connection.fetch.register({path:'/api/joyhouse-creator/media',methods:['GET','HEAD'],requestBody:'buffered',async fetch(request){
        try {return await production.stream(request);} catch(error){return new Response(error instanceof StudioError?error.message:'MEDIA_FAILED',{status:error instanceof StudioError && error.message==='NOT_FOUND'?404:400,headers:{'Cache-Control':'no-store'}});}
    }});
    // 复用 Harness 已鉴权且仅 owner 可调用的 exact Fetch 路由。
    ctx.connection.fetch.register({
        path: '/api/joyhouse-creator/call', methods: ['POST'], requestBody: 'buffered',
        async fetch(request) {
            if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
                return new Response('JSON required', { status: 415 });
            const message = clientRequestSchema.safeParse(await request.json().catch(() => null));
            if (!message.success || message.data.method !== 'joyhouse-creator/call')
                return new Response('Invalid RPC envelope', { status: 400 });
            const payload = message.data.payload as {
                method?: unknown;
                params?: unknown;
            } | null;
            if (!payload || typeof payload.method !== 'string')
                return new Response('Invalid method', { status: 400 });
            return Response.json({ type: 'server-response', rpcId: message.data.rpcId, result: await handle(payload.method, payload.params, request.signal) });
        },
    });
}

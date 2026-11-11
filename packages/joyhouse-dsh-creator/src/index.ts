import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-connection';
import type {} from '@deepseek-ai/dsh-host-webserver';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { dshHomePath } from '@deepseek-ai/dsh-home-paths';
import { CreatorStore } from './store.ts';
import { CreatorService } from './service.ts';
import { StudioError } from './contracts.ts';
import type { ModelOption } from './contracts.ts';
export const name = 'joyhouse-creator';
export const inject = ['connection', 'llm', 'webServer'];
export function apply(ctx: Context): void {
    // 本插件的私有资料只允许本地运行时访问，不向局域网部署开放。
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(ctx.webServer.host)
        || ctx.connection.allowsRemoteAuthorities)
        throw new Error('CREATOR_LOOPBACK_REQUIRED');
    const service = new CreatorService(new CreatorStore(dshHomePath('joyhouse', 'creator', 'creator.sqlite')), {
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
    });
    ctx.effect(() => () => service.dispose(), 'creator: private store and model tasks');
    ctx.connection.rpc.handle('/joyhouse-creator', async (method, payload, signal, peer) => {
        // Harness 0.2 以 Peer 身份代替旧的 authority 注册选项。
        if (peer?.principal.kind !== 'owner')
            return { ok: false, error: { code: 'forbidden', message: 'CREATOR_OWNER_REQUIRED', details: {} } };
        try {
            return { ok: true, value: await service.call(method, payload, signal) };
        }
        catch (error) {
            return { ok: false, error: { code: 'internal', message: error instanceof StudioError ? error.message : 'CREATOR_UNAVAILABLE', details: {} } };
        }
    });
}

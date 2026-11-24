import { CompatibleMediaProviderAdapter, GenerationProviderTransportError, runtimeGenerationConfiguration } from './aiai.ts';
import type { GenerationTaskSnapshot } from './aiai-types.ts';
import type { GenerationSpec } from './media-options.ts';
import type { Family } from './catalog.ts';

/** A generation expressed once, independently of the gateway protocol that carries it. */
export interface GenerationRequest { kind: 'image' | 'video'; model: string; prompt: string; spec: GenerationSpec; firstFrame?: string }
export interface GatewayCallOptions { apiKey: string; baseUrl: string; fetch?: typeof fetch; signal?: AbortSignal; timeoutMs?: number }
export interface FamilyAdapter {
    readonly family: Family;
    start(request: GenerationRequest, options: GatewayCallOptions): Promise<GenerationTaskSnapshot>;
    poll(taskId: string, options: GatewayCallOptions & { model: string }): Promise<GenerationTaskSnapshot>;
}

const PROTOCOL: Record<Family, 'aiai-v1' | 'openai-media-v1'> = { 'openai-image': 'openai-media-v1', 'openai-video': 'openai-media-v1', 'aiai-image': 'aiai-v1', 'aiai-video': 'aiai-v1' };
const KIND: Record<Family, GenerationRequest['kind']> = { 'openai-image': 'image', 'openai-video': 'video', 'aiai-image': 'image', 'aiai-video': 'video' };
const compatible = new CompatibleMediaProviderAdapter();

class CompatibleFamilyAdapter implements FamilyAdapter {
    readonly family: Family;
    constructor(family: Family) { this.family = family; }
    private options(model: string, options: GatewayCallOptions) {
        return {
            apiKey: options.apiKey, config: runtimeGenerationConfiguration(options.baseUrl, model, model, PROTOCOL[this.family]),
            ...(options.fetch ? { fetch: options.fetch } : {}), ...(options.signal ? { signal: options.signal } : {}), ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
        };
    }
    start(request: GenerationRequest, options: GatewayCallOptions) {
        if (KIND[this.family] !== request.kind) throw new GenerationProviderTransportError('GENERATION_PROVIDER_FAMILY_INVALID', '模型家族与生成类型不一致。', { submissionOutcome: 'not-submitted' });
        return compatible.start({
            kind: request.kind, prompt: request.prompt, aspectRatio: request.spec.aspectRatio, resolution: request.spec.resolution,
            ...(request.spec.durationSeconds === undefined ? {} : { durationSeconds: request.spec.durationSeconds }),
            ...(request.firstFrame === undefined ? {} : { firstFrame: request.firstFrame }),
        }, this.options(request.model, options));
    }
    poll(taskId: string, options: GatewayCallOptions & { model: string }) { return compatible.poll(KIND[this.family], taskId, this.options(options.model, options)); }
}

const ADAPTERS: Record<Family, FamilyAdapter> = {
    'openai-image': new CompatibleFamilyAdapter('openai-image'), 'openai-video': new CompatibleFamilyAdapter('openai-video'),
    'aiai-image': new CompatibleFamilyAdapter('aiai-image'), 'aiai-video': new CompatibleFamilyAdapter('aiai-video'),
};
export function adapterFor(family: Family): FamilyAdapter { return ADAPTERS[family]; }

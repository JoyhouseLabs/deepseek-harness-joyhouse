import type { StudioState, ModelOption, RequestData } from './contracts.ts';
import { StudioError, fail, object, text } from './contracts.ts';
import { CreatorStore } from './store.ts';
import { SYSTEM, exportProject } from './prompts.ts';
export interface ModelGateway {
    models(): Promise<ModelOption[]>;
    stream(provider: string, model: string, prompt: string, system: string, signal: AbortSignal): AsyncIterable<{
        type: string;
        text?: string;
        reason?: {
            kind: string;
        };
    }>;
}
export class CreatorService {
    readonly store: CreatorStore;
    readonly models: ModelGateway;
    private active = new Map<string, AbortController>();
    private pending = new Set<Promise<void>>();
    private disposed = false;
    constructor(store: CreatorStore, models: ModelGateway) { this.store = store; this.models = models; store.interruptRunning(); }
    async call(method: string, input: unknown): Promise<unknown> {
        if (this.disposed)
            fail('UNAVAILABLE');
        const data = object(input);
        if (method === 'state')
            return this.state();
        if (method === 'models')
            return this.models.models();
        if (method === 'export') {
            const p = this.store.read().projects.find(p => p.id === data.id && p.identityId === data.identityId);
            if (!p)
                fail('NOT_FOUND');
            if (!p.revisions.length)
                fail('EMPTY_DRAFT');
            return { name: p.title, markdown: exportProject(p) };
        }
        if (method === 'job.cancel') {
            const id = text(data.id, 80, true), job = this.store.read().jobs.find(j => j.id === id && j.identityId === data.identityId);
            if (!job)
                fail('NOT_FOUND');
            this.store.finish(id, 'cancelled', '', 'CANCELLED');
            this.active.get(id)?.abort();
            return { id };
        }
        if (method === 'job.start') {
            if (data.consent !== true)
                fail('CONSENT_REQUIRED');
            const routes = await this.models.models();
            if (!routes.some(m => m.provider === data.provider && m.model === data.model))
                fail('MODEL_UNAVAILABLE');
            if (this.disposed)
                fail('UNAVAILABLE');
            const result = this.store.mutate(method, data), job = this.store.read().jobs.find(j => j.id === result.id)!;
            if (job.status === 'running' && !this.active.has(job.id)) {
                const controller = new AbortController();
                this.active.set(job.id, controller);
                const promise = this.generate(job.id, controller);
                this.pending.add(promise);
                void promise.then(() => this.pending.delete(promise), () => this.pending.delete(promise));
            }
            return result;
        }
        return this.store.mutate(method, data);
    }
    state(): StudioState { return this.store.read(); }
    private async generate(id: string, controller: AbortController): Promise<void> {
        const job = this.store.read().jobs.find(j => j.id === id)!, signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
        try {
            let result = '', finished = false;
            for await (const chunk of this.models.stream(job.provider, job.model, job.prompt, SYSTEM, signal)) {
                signal.throwIfAborted();
                if (chunk.type === 'text-delta')
                    result += chunk.text ?? '';
                if (chunk.type === 'finish') {
                    if (chunk.reason?.kind !== 'stop')
                        fail('OUTPUT_INCOMPLETE');
                    finished = true;
                }
                if (chunk.type === 'tool-call-delta')
                    fail('TOOLS_NOT_ALLOWED');
                if (result.length > (job.kind === 'style' ? 20000 : 60000))
                    fail('OUTPUT_LIMIT');
            }
            signal.throwIfAborted();
            if (!finished || !result.trim())
                fail('EMPTY_OUTPUT');
            if (!this.disposed)
                this.store.finish(id, 'completed', result.trim());
        }
        catch (error) {
            if (!this.disposed)
                this.store.finish(id, controller.signal.aborted ? 'cancelled' : 'failed', '', signal.aborted ? (controller.signal.aborted ? 'CANCELLED' : 'TIMEOUT') : error instanceof StudioError ? error.message : 'MODEL_FAILED');
        }
        finally {
            this.active.delete(id);
        }
    }
    async idle(): Promise<void> { await Promise.all([...this.pending]); }
    dispose(): void { this.disposed = true; for (const c of this.active.values())
        c.abort(); this.store.close(); }
}

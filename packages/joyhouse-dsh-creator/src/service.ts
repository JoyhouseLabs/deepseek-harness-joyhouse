import { isVideoFormat } from './contracts.ts';
import { randomUUID } from 'node:crypto';
import { EDIT_SYSTEM, editRequest, parseEditSuggestion } from './edit-assist.ts';
import type { StudioState, ModelOption, RequestData, Job } from './contracts.ts';
import { StudioError, fail, object, text } from './contracts.ts';
import { CreatorStore } from './store.ts';
import { SYSTEM, exportProject } from './prompts.ts';
import { parseStoryboard, parseChapterStoryboard, productionPackage } from './storyboard.ts';
import { parseLayout } from './layout.ts';
import type { ProductionService } from './media.ts';
import { reviewed } from './workflow.ts';
import { PROFILE_SYSTEM, profileRequest, profilePrompt, parseProfileSuggestion } from './profile-assist.ts';
import type { ProfileSuggestion } from './profile-assist.ts';
import { PIPELINE_METHODS, PipelineService } from './pipeline/service.ts';
import { readCreative, readScript } from './pipeline/content.ts';
import { readPipeline } from './pipeline/store.ts';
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
    private completions = new Map<string, Promise<void>>();
    private disposed = false;
    private profileController: AbortController | null = null;
    readonly production: ProductionService | undefined;
    readonly pipeline: PipelineService;
    constructor(store: CreatorStore, models: ModelGateway, production?: ProductionService) {
        this.production = production; this.store = store; this.models = models; store.interruptRunning();
        this.pipeline = new PipelineService(store, {
            launch: id => this.launch(id),
            wait: (id, signal) => this.waitJob(id, signal),
            cancel: (identityId, id) => { this.store.finish(id, 'cancelled', '', 'CANCELLED'); this.active.get(id)?.abort(); },
        }, () => this.models.models());
    }
    async call(method: string, input: unknown, signal?: AbortSignal): Promise<unknown> {
        if (this.disposed)
            fail('UNAVAILABLE');
        const data = object(input);
        if (method.startsWith('pipeline.')) {
            if (!PIPELINE_METHODS.includes(method)) fail('INVALID_INPUT');
            return this.pipeline.call(method, data);
        }
        // Director stages are started only through the pipeline, which freezes and checks their input.
        if (method === 'job.start' && (data.kind === 'creative' || data.kind === 'script')) fail('INVALID_INPUT');
        if (method.startsWith('media.')) {
            if (!this.production)
                fail('UNAVAILABLE');
            return this.production.call(method, data);
        }
        if (method === 'edit.suggest') return this.suggestEdit(data, signal);
        if (method === 'profile.suggest')
            return this.suggestProfile(data, signal);
        if (method === 'state')
            return this.state();
        if (method === 'models')
            return this.models.models();
        if (method === 'export' || method === 'export.production') {
            const p = this.store.read().projects.find(p => p.id === data.id && p.identityId === data.identityId);
            if (!p)
                fail('NOT_FOUND');
            if (!p.revisions.length)
                fail('EMPTY_DRAFT');
            if (!reviewed(p))
                fail('REVIEW_REQUIRED');
            if (method === 'export.production') {
                if (!isVideoFormat(p.format))
                    fail('VIDEO_ONLY');
                return { name: p.title, ...productionPackage(p) };
            }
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
            if (this.profileController)
                fail('BUSY');
            const result = this.store.mutate(method, data);
            this.launch(result.id);
            return result;
        }
        return this.store.mutate(method, data);
    }
    /** Starts a persisted running job once; completions let the director await it without polling. */
    private launch(id: string): void {
        const job = this.store.read().jobs.find(j => j.id === id);
        if (this.disposed || !job || job.status !== 'running' || this.active.has(id)) return;
        const controller = new AbortController();
        this.active.set(id, controller);
        const promise = this.generate(id, controller);
        this.pending.add(promise);
        this.completions.set(id, promise);
        const forget = () => { this.pending.delete(promise); this.completions.delete(id); };
        void promise.then(forget, forget);
    }
    async waitJob(id: string, signal?: AbortSignal): Promise<Job> {
        const pending = this.completions.get(id);
        if (pending && signal) {
            await Promise.race([pending, new Promise<never>((_resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('CANCELLED')), { once: true }); })]);
        }
        else if (pending) await pending;
        return this.store.read().jobs.find(j => j.id === id)!;
    }
    state(): StudioState { return this.store.read(); }
    private async suggestProfile(data: RequestData, callerSignal?: AbortSignal): Promise<ProfileSuggestion> {
        if (data.consent !== true) fail('CONSENT_REQUIRED');
        const request = profileRequest(data);
        return this.runSuggestion(data, profilePrompt(request), PROFILE_SYSTEM, raw => parseProfileSuggestion(raw, request.fields), callerSignal);
    }
    private async suggestEdit(data: RequestData, callerSignal?: AbortSignal) {
        if (data.consent !== true) fail('CONSENT_REQUIRED');
        const project = this.store.read().projects.find(p => p.id === data.projectId && p.identityId === data.identityId);
        if (!project) fail('NOT_FOUND');
        const request = editRequest(data, project);
        return this.runSuggestion(data, request.prompt, EDIT_SYSTEM, raw => parseEditSuggestion(raw, request.limit), callerSignal);
    }
    private async runSuggestion<T>(data: RequestData, prompt: string, system: string, parse: (raw: string) => T, callerSignal?: AbortSignal): Promise<T> {
        const provider = text(data.provider, 150, true), model = text(data.model, 200, true);
        if (this.profileController || this.store.read().jobs.some(job => job.status === 'running'))
            fail('BUSY');
        const controller = new AbortController();
        this.profileController = controller;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000), ...(callerSignal ? [callerSignal] : [])]);
        try {
            signal.throwIfAborted();
            const routes = await this.models.models();
            signal.throwIfAborted();
            if (!routes.some(route => route.provider === provider && route.model === model))
                fail('MODEL_UNAVAILABLE');
            let output = '', finished = false;
            for await (const chunk of this.models.stream(provider, model, prompt, system, signal)) {
                signal.throwIfAborted();
                if (chunk.type === 'text-delta')
                    output += chunk.text ?? '';
                if (chunk.type === 'finish') {
                    if (chunk.reason?.kind !== 'stop')
                        fail('OUTPUT_INCOMPLETE');
                    finished = true;
                }
                if (chunk.type === 'tool-call-delta')
                    fail('TOOLS_NOT_ALLOWED');
                if (output.length > 32000)
                    fail('OUTPUT_LIMIT');
            }
            signal.throwIfAborted();
            if (!finished || !output.trim())
                fail('EMPTY_OUTPUT');
            return parse(output);
        }
        catch (error) {
            if (signal.aborted)
                fail(controller.signal.aborted || callerSignal?.aborted ? 'CANCELLED' : 'TIMEOUT');
            if (error instanceof StudioError)
                throw error;
            return fail('MODEL_FAILED');
        }
        finally {
            this.profileController = null;
        }
    }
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
            if (job.kind === 'storyboard') {
                const p = this.store.read().projects.find(p => p.id === job.projectId)!;
                if (job.chapterId) { parseChapterStoryboard(result, p, job.chapterId); }
                else result = JSON.stringify(parseStoryboard(result, p), null, 2);
            }
            if (job.kind === 'layout')
                result = JSON.stringify(parseLayout(result, this.store.read().projects.find(p => p.id === job.projectId)!), null, 2);
            if (job.kind === 'creative' || job.kind === 'script') {
                const brief = readPipeline(this.store.db, job.projectId!)?.briefs.at(-1);
                if (!brief) fail('PIPELINE_BRIEF_REQUIRED');
                result = JSON.stringify(job.kind === 'creative' ? readCreative(result) : readScript(result, brief.durationSeconds), null, 2);
            }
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
    dispose(): void {
        this.disposed = true;
        this.production?.dispose();
        this.pipeline.dispose();
        this.profileController?.abort();
        for (const c of this.active.values())
            c.abort();
        this.store.close();
    }
}

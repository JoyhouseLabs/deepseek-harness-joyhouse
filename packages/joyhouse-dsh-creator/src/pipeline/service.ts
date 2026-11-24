import { randomUUID } from 'node:crypto';
import { storyboardCurrent } from '../storyboard.ts';
import { fail, object, text } from '../contracts.ts';
import type { Job, ModelOption, RequestData } from '../contracts.ts';
import type { CreatorStore } from '../store.ts';
import { STAGES, TEXT_STAGES } from './content.ts';
import type { PipelineJobView, PipelineState, PipelineView, Stage, StageView, TextStage } from './content.ts';
import { nextStage, readPipeline, writePipeline } from './store.ts';

export const PIPELINE_METHODS = ['pipeline.create', 'pipeline.state', 'pipeline.brief.save', 'pipeline.generate', 'pipeline.adopt', 'pipeline.run', 'pipeline.cancel'];
/** Only a malformed structure is retried automatically; timeouts and model errors wait for the user. */
const RETRYABLE = new Set(['PIPELINE_OUTPUT_INVALID', 'INVALID_STORYBOARD']);
const isText = (value: unknown): value is TextStage => TEXT_STAGES.includes(value as TextStage);

/** Text jobs stay owned by the creator service; the director only launches, awaits and cancels them. */
export interface PipelineJobs {
    launch(jobId: string): void;
    wait(jobId: string, signal?: AbortSignal): Promise<Job>;
    cancel(identityId: string, jobId: string): void;
}

export class PipelineService {
    private readonly store: CreatorStore;
    private readonly jobs: PipelineJobs;
    private readonly models: () => Promise<ModelOption[]>;
    private readonly active = new Map<string, AbortController>();
    private disposed = false;
    constructor(store: CreatorStore, jobs: PipelineJobs, models: () => Promise<ModelOption[]>) {
        this.store = store; this.jobs = jobs; this.models = models;
        store.db.exec('CREATE TABLE IF NOT EXISTS pipeline (id TEXT PRIMARY KEY, document TEXT NOT NULL)');
        // Nothing is resumed automatically after a restart; a stopped run is restarted by the user.
        for (const row of store.db.prepare('SELECT id FROM pipeline').all() as { id: string }[]) {
            const state = readPipeline(store.db, row.id);
            if (!state) continue;
            let changed = state.run !== null;
            state.run = null;
            for (const run of state.runs)
                if (run.status === 'running') { Object.assign(run, { status: 'stopped', finished: new Date().toISOString(), note: 'INTERRUPTED' }); changed = true; }
            for (const stored of Object.values(state.stages))
                if (stored.status === 'running') { Object.assign(stored, { status: 'attention', note: 'INTERRUPTED', at: new Date().toISOString() }); changed = true; }
            if (changed) writePipeline(store.db, state);
        }
    }

    async call(method: string, input: unknown): Promise<unknown> {
        if (this.disposed) fail('UNAVAILABLE');
        const d = object(input);
        if (method === 'pipeline.state') return this.view(d);
        if (method === 'pipeline.create' || method === 'pipeline.brief.save' || method === 'pipeline.adopt') return this.store.mutate(method, d);
        if (method === 'pipeline.cancel') {
            const before = readPipeline(this.store.db, text(d.id, 80, true));
            const result = this.store.mutate(method, d);
            this.active.get(d.id as string)?.abort();
            for (const stored of Object.values(before?.stages ?? {}))
                if (stored.status === 'running' && stored.jobId) this.jobs.cancel(text(d.identityId, 80, true), stored.jobId);
            return result;
        }
        if (d.consent !== true) fail('CONSENT_REQUIRED');
        const routes = await this.models();
        if (!routes.some(route => route.provider === d.provider && route.model === d.model)) fail('MODEL_UNAVAILABLE');
        const result = this.store.mutate(method, d) as { id: string; jobId?: string };
        if (result.jobId) void this.advance(result.jobId, result.id);
        return result;
    }

    private mutate(method: string, data: RequestData): { id: string; jobId?: string } {
        return this.store.mutate(method, { ...data, version: this.store.read().version, operationId: randomUUID() }) as { id: string; jobId?: string };
    }
    private launch(jobId: string): Job | undefined {
        this.jobs.launch(jobId);
        return this.store.read().jobs.find(job => job.id === jobId);
    }

    /** The director: runs one stage, records it, and in standard mode keeps going until the storyboard. */
    private async advance(jobId: string, runId: string): Promise<void> {
        const first = this.launch(jobId);
        if (!first?.projectId) return;
        const { projectId, identityId } = first, controller = new AbortController();
        this.active.set(projectId, controller);
        const finish = (status: 'done' | 'attention', note?: string) => this.mutate('pipeline.finish', { identityId, id: projectId, run: runId, status, ...(note ? { note } : {}) });
        try {
            let current = first, retried = false;
            for (;;) {
                const job = await this.jobs.wait(current.id, controller.signal);
                if (controller.signal.aborted || this.disposed) return;
                const stage = current.kind as TextStage;
                if (job.status !== 'completed') {
                    if (job.status === 'failed' && !retried && RETRYABLE.has(job.error)) {
                        // Record the failed attempt first: a stage that still counts as running refuses a new job.
                        this.mutate('pipeline.result', { identityId, id: projectId, stage, jobId: job.id });
                        retried = true;
                        const next = this.mutate('pipeline.job', { identityId, id: projectId, stage, run: runId, provider: current.provider, model: current.model, feedback: `上一次输出未通过校验（${job.error}）。请只输出一个符合结构要求的 JSON 对象，不要输出其他文字。` });
                        current = this.launch(next.jobId!)!;
                        continue;
                    }
                    this.mutate('pipeline.result', { identityId, id: projectId, stage, jobId: job.id });
                    finish('attention');
                    return;
                }
                retried = false;
                const result = this.mutate('pipeline.result', { identityId, id: projectId, stage, jobId: job.id });
                const state = readPipeline(this.store.db, projectId), run = state?.runs.find(item => item.id === runId);
                if (!state || !run || run.status !== 'running') return;
                if (state.stages[stage].status === 'attention') { finish('attention'); return; }
                // Every run but a standard-video run stops at the candidate; the automatic one adopts each stage, the last included.
                if (!run.auto) { finish('done'); return; }
                try { this.mutate('pipeline.adopt', { identityId, id: projectId, stage, candidateId: result.id, ...(stage === 'storyboard' ? { jobId: job.id } : {}) }); }
                catch (error) { finish('attention', error instanceof Error ? error.message : undefined); return; }
                if (stage === run.through) { finish('done'); return; }
                const project = this.store.read().projects.find(item => item.id === projectId), after = project ? readPipeline(this.store.db, projectId) : null;
                const next = project && after ? nextStage(after, project) : null;
                if (!next) { finish('done'); return; }
                const started = this.mutate('pipeline.job', { identityId, id: projectId, stage: next, run: runId, provider: current.provider, model: current.model });
                current = this.launch(started.jobId!)!;
            }
        }
        catch {
            // Nothing is resubmitted, but a run must never be left looking active after an unexpected failure.
            if (controller.signal.aborted || this.disposed) return;
            try { finish('attention'); }
            catch { /* The store is already closing; the restart pass marks the run interrupted. */ }
        }
        finally { if (this.active.get(projectId) === controller) this.active.delete(projectId); }
    }

    private view(d: RequestData): PipelineView {
        const studio = this.store.read();
        const project = studio.projects.find(p => p.id === d.id && p.identityId === d.identityId && p.format === 'promo-video');
        const state = project ? readPipeline(this.store.db, project.id) : null;
        if (!project || !state) fail('NOT_FOUND');
        const next = nextStage(state, project), reach = next ? TEXT_STAGES.indexOf(next) : TEXT_STAGES.length;
        const stages = STAGES.map((stage): StageView => {
            const stored = state.stages[stage];
            if (stage === 'brief') return { stage, status: state.briefs.length ? 'done' : 'idle', note: '', jobId: '', attempts: 0 };
            if (!isText(stage)) return { stage, status: 'later', note: '', jobId: '', attempts: 0 };
            // A storyboard saved by hand in the editor counts as done even while an AI candidate is waiting.
            const saved = stage === 'storyboard' && storyboardCurrent(project);
            if (stored.status && !(saved && stored.status === 'candidate')) return { stage, status: stored.status, note: stored.note, jobId: stored.jobId, attempts: stored.attempts };
            return { stage, status: TEXT_STAGES.indexOf(stage) < reach || saved ? 'done' : 'idle', note: '', jobId: '', attempts: stored.attempts };
        });
        return {
            ...state, stages, next,
            jobs: studio.jobs.filter(job => job.projectId === project.id && isText(job.kind)).slice(-5).map((job): PipelineJobView => ({ id: job.id, kind: job.kind, status: job.status, error: job.error, created: job.created, adopted: job.adopted })),
        };
    }

    dispose(): void { this.disposed = true; for (const controller of this.active.values()) controller.abort(); }
}

import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { storyboardCurrent } from '../storyboard.ts';
import { fail, ids, object, text } from '../contracts.ts';
import type { StudioState, RequestData, Identity, Project } from '../contracts.ts';
import { planFor, readBrief, readCreative, readMode, readScript, scriptMarkdown } from './content.ts';
import { STAGES, TEXT_STAGES } from './content.ts';
import type { Brief, BriefRevision, Direction, Mode, PipelineInput, PipelineRun, PipelineState, Stage, StageState, TextStage } from './content.ts';

type Change = (action: string, data: RequestData) => { id: string };
const now = (): string => new Date().toISOString();
const isText = (value: unknown): value is TextStage => TEXT_STAGES.includes(value as TextStage);

export function emptyPipeline(id: string, identityId: string, mode: Mode, brief: BriefRevision): PipelineState {
    const stage = (): StageState => ({ status: '', note: '', jobId: '', attempts: 0, at: '' });
    return {
        schema: 1, id, identityId, mode, created: now(), briefs: [brief], creatives: [], scripts: [],
        adopted: { briefId: brief.id, creativeId: null, directionId: null, scriptId: null },
        stages: Object.fromEntries(STAGES.map(name => [name, stage()])) as Record<Stage, StageState>, runs: [], run: null,
    };
}
export function readPipeline(db: Pick<DatabaseSync, 'prepare'>, id: string): PipelineState | null {
    let document: unknown;
    try { document = (db.prepare('SELECT document FROM pipeline WHERE id=?').get(id) as { document?: unknown } | undefined)?.document; }
    catch { return null; }
    if (typeof document !== 'string') return null;
    try { const value: unknown = JSON.parse(document); return object(value).schema === 1 ? value as PipelineState : null; }
    catch { return null; }
}
export function writePipeline(db: Pick<DatabaseSync, 'prepare'>, state: PipelineState): void {
    const json = JSON.stringify(state);
    if (json.length > 4 * 1024 * 1024) fail('LIMIT');
    db.prepare('INSERT INTO pipeline VALUES (?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(state.id, json);
}

/** The first text stage that is not done for the current brief; null once a storyboard is in place. */
export function nextStage(state: PipelineState, project: Project): TextStage | null {
    const briefId = state.briefs.at(-1)?.id;
    const creative = state.creatives.find(item => item.id === state.adopted.creativeId && item.briefId === briefId);
    if (!creative) return 'creative';
    const script = state.scripts.find(item => item.id === state.adopted.scriptId && item.creativeId === creative.id && item.directionId === state.adopted.directionId);
    if (!script) return 'script';
    return storyboardCurrent(project) ? null : 'storyboard';
}
function pipelineInput(state: PipelineState, stage: TextStage): PipelineInput {
    const brief = state.briefs.at(-1);
    if (!brief) fail('PIPELINE_BRIEF_REQUIRED');
    if (stage === 'creative') return { stage, brief, direction: null };
    const creative = state.creatives.find(item => item.id === state.adopted.creativeId && item.briefId === brief.id);
    const direction: Direction | undefined = creative?.directions.find(item => item.id === state.adopted.directionId);
    if (!creative || !direction) fail('PIPELINE_ORDER');
    if (stage === 'script') return { stage, brief, direction };
    if (!state.scripts.some(item => item.id === state.adopted.scriptId && item.creativeId === creative.id && item.directionId === direction.id)) fail('PIPELINE_ORDER');
    return { stage, brief, direction };
}
function startStage(state: PipelineState, project: Project, stage: TextStage, d: RequestData, change: Change): { id: string } {
    const stored = state.stages[stage];
    if (stored.status === 'running') fail('BUSY');
    const result = change('job.start', {
        identityId: project.identityId, projectId: project.id, kind: stage, provider: d.provider, model: d.model, consent: true,
        referenceIds: project.references.map(reference => reference.id), brief: d.feedback === undefined ? '' : text(d.feedback, 2000), pipeline: pipelineInput(state, stage),
    });
    Object.assign(stored, { status: 'running', note: '', jobId: result.id, attempts: stored.attempts + 1, at: now() });
    return result;
}

/** Runs inside the studio transaction, so adopting a candidate and writing the project plan, draft or storyboard commit together. */
export function pipelineMutation(db: DatabaseSync, s: StudioState, identity: Identity, action: string, d: RequestData, change: Change): { id: string; jobId?: string } {
    if (action === 'pipeline.create') {
        if (s.projects.filter(p => p.identityId === identity.id).length >= 100) fail('LIMIT');
        const brief = readBrief(d.brief), id = randomUUID(), created = now();
        const references = (d.referenceIds === undefined ? [] : ids(d.referenceIds)).map(referenceId => {
            const reference = s.references.find(item => item.id === referenceId && item.identityId === identity.id);
            if (!reference) fail('WRONG_IDENTITY');
            return structuredClone(reference);
        });
        s.projects.push({ id, identityId: identity.id, title: brief.title, format: 'promo-video', profile: structuredClone(identity), topic: { id: randomUUID(), identityId: identity.id, title: brief.title, brief: brief.product, created }, references, revisions: [], created });
        writePipeline(db, emptyPipeline(id, identity.id, readMode(d.mode), { ...brief, id: randomUUID(), created }));
        return { id };
    }
    const project = s.projects.find(p => p.id === d.id && p.identityId === identity.id && p.format === 'promo-video');
    const state = project ? readPipeline(db, project.id) : null;
    if (!project || !state) fail('NOT_FOUND');
    if (action === 'pipeline.brief.save') {
        if (state.run) fail('BUSY');
        if (d.baseBrief !== (state.briefs.at(-1)?.id ?? null)) fail('PIPELINE_CONFLICT');
        if (state.briefs.length >= 50) fail('LIMIT');
        const brief = readBrief(d.brief);
        // Adopted work is not deleted; it simply stops counting because it was made from an earlier brief.
        state.briefs.push({ ...brief, id: randomUUID(), created: now() });
        project.title = brief.title;
        writePipeline(db, state);
        return { id: project.id };
    }
    if (action === 'pipeline.job') {
        // Internal: continues or retries a stage inside the run that is already active.
        const stage = d.stage;
        if (!isText(stage)) fail('INVALID_INPUT');
        const result = startStage(state, project, stage, d, change);
        writePipeline(db, state);
        return { id: project.id, jobId: result.id };
    }
    if (action === 'pipeline.run' || action === 'pipeline.generate') {
        if (state.run) fail('BUSY');
        const stage = action === 'pipeline.run' ? nextStage(state, project) ?? fail('PIPELINE_COMPLETE') : d.stage;
        if (!isText(stage)) fail('INVALID_INPUT');
        // Only a standard-video run adopts by itself. Regenerating one stage always stops at its candidate.
        const auto = action === 'pipeline.run' && state.mode === 'standard';
        const run: PipelineRun = { id: randomUUID(), through: auto ? 'storyboard' : stage, auto, status: 'running', started: now(), finished: null, provider: text(d.provider, 150, true), model: text(d.model, 200, true), note: '' };
        state.runs.push(run);
        if (state.runs.length > 20) state.runs.shift();
        state.run = run.id;
        const result = startStage(state, project, stage, d, change);
        writePipeline(db, state);
        return { id: run.id, jobId: result.id };
    }
    if (action === 'pipeline.result') {
        const stage = d.stage;
        if (!isText(stage)) fail('INVALID_INPUT');
        const stored = state.stages[stage];
        const job = s.jobs.find(item => item.id === d.jobId && item.projectId === project.id && item.kind === stage);
        if (!job || stored.status !== 'running' || stored.jobId !== job.id) return { id: project.id };
        if (job.status !== 'completed') Object.assign(stored, { status: 'attention', note: job.error || job.status, at: now() });
        else if (stage === 'storyboard') Object.assign(stored, { status: 'candidate', at: now() });
        else {
            if (stage === 'creative' && state.creatives.length >= 100 || stage === 'script' && state.scripts.length >= 100) fail('LIMIT');
            try {
                const id = randomUUID();
                if (stage === 'creative') {
                    const creative = readCreative(job.result);
                    state.creatives.push({ id, jobId: job.id, briefId: state.briefs.at(-1)!.id, created: now(), directions: creative.directions, recommended: creative.recommended });
                }
                else {
                    const script = readScript(job.result, state.briefs.at(-1)!.durationSeconds);
                    state.scripts.push({ id, jobId: job.id, creativeId: state.adopted.creativeId!, directionId: state.adopted.directionId!, created: now(), titleOptions: script.titleOptions, beats: script.beats });
                }
                Object.assign(stored, { status: 'candidate', at: now() });
                writePipeline(db, state);
                return { id };
            }
            catch (error) {
                // A completed job was already validated; if it still cannot be read, the stage needs the user rather than a retry loop.
                Object.assign(stored, { status: 'attention', note: error instanceof Error ? error.message : 'PIPELINE_OUTPUT_INVALID', at: now() });
            }
        }
        writePipeline(db, state);
        return { id: project.id };
    }
    if (action === 'pipeline.adopt') {
        const stage = d.stage;
        if (!isText(stage)) fail('INVALID_INPUT');
        if (state.stages[stage].status === 'running') fail('BUSY');
        const brief = state.briefs.at(-1)!;
        if (stage === 'creative') {
            const creative = state.creatives.find(item => item.id === d.candidateId && item.briefId === brief.id);
            if (!creative) fail('PIPELINE_STALE');
            const direction = creative.directions.find(item => item.id === d.directionId) ?? (d.directionId === undefined ? creative.directions[creative.recommended] : undefined);
            if (!direction) fail('INVALID_INPUT');
            if ((project.plans?.length ?? 0) >= 100) fail('LIMIT');
            const plan = planFor(brief, direction);
            (project.plans ??= []).push({ id: randomUUID(), research: plan.research, outline: plan.outline, created: now() });
            // A different direction invalidates whatever was built on the previous one.
            state.adopted = { briefId: brief.id, creativeId: creative.id, directionId: direction.id, scriptId: null };
        }
        else if (stage === 'script') {
            const script = state.scripts.find(item => item.id === d.candidateId && item.creativeId === state.adopted.creativeId && item.directionId === state.adopted.directionId);
            if (!script) fail('PIPELINE_STALE');
            if (project.revisions.length >= 100) fail('LIMIT');
            project.revisions.push({ id: randomUUID(), content: scriptMarkdown(script), origin: 'model', jobId: script.jobId || null, created: now() });
            state.adopted.scriptId = script.id;
        }
        else {
            const job = s.jobs.find(item => item.id === d.jobId && item.projectId === project.id && item.kind === 'storyboard' && item.status === 'completed' && !item.adopted);
            if (!job) fail('INVALID_JOB');
            const shots: unknown = object(JSON.parse(job.result)).shots;
            const total = (Array.isArray(shots) ? shots : []).reduce((sum, shot) => sum + Number(object(shot).durationSeconds), 0);
            if (Math.abs(total - brief.durationSeconds) > brief.durationSeconds * 0.3) fail('PIPELINE_DURATION_MISMATCH');
            change('job.adopt', { identityId: identity.id, id: job.id });
        }
        Object.assign(state.stages[stage], { status: '', note: '', jobId: '' });
        writePipeline(db, state);
        return { id: project.id };
    }
    if (action === 'pipeline.finish') {
        const run = state.runs.find(item => item.id === d.run);
        if (!run || state.run !== run.id || run.status !== 'running') return { id: project.id };
        if (d.status !== 'done' && d.status !== 'stopped' && d.status !== 'attention') fail('INVALID_INPUT');
        Object.assign(run, { status: d.status, finished: now(), note: d.note === undefined ? '' : text(d.note, 200) });
        state.run = null;
        writePipeline(db, state);
        return { id: project.id };
    }
    if (action === 'pipeline.cancel') {
        const run = state.runs.find(item => item.id === state.run);
        if (run) Object.assign(run, { status: 'stopped', finished: now(), note: 'CANCELLED' });
        state.run = null;
        // The remote model call is abandoned; its job is cancelled separately by the service.
        for (const stored of Object.values(state.stages))
            if (stored.status === 'running') Object.assign(stored, { status: 'attention', note: 'CANCELLED', at: now() });
        writePipeline(db, state);
        return { id: project.id };
    }
    return fail('UNKNOWN_ACTION');
}

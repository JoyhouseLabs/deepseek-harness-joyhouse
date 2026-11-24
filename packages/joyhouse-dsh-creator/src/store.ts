import { publicationFields } from './publication.ts';
import { contentKey } from './media-types.ts';
import { seriesMutation } from './series-store.ts';
import { pipelineMutation } from './pipeline/store.ts';
import type { PipelineInput } from './pipeline/content.ts';
import { xReady } from './x-posts.ts';
import { isVideoFormat, isXFormat } from './contracts.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { fail, object, text, ids, profile, sourceUrl } from './contracts.ts';
import type { StudioState, RequestData, Job, Project, Reference, Identity, Topic } from './contracts.ts';
import { storyboard, parseStoryboard, storyboardCurrent, storyboardComplete, parseChapterStoryboard } from './storyboard.ts';
import { layout, parseLayout, layoutCurrent } from './layout.ts';
import { prompt } from './prompts.ts';
const now = (): string => new Date().toISOString();
function byId<T extends {
    id: string;
}>(items: T[], id: unknown): T { const found = items.find(item => item.id === id); if (!found)
    fail('NOT_FOUND'); return found; }
function owned<T extends {
    id: string;
    identityId: string;
}>(items: T[], id: unknown, identityId: string): T { const row = byId(items, id); if (row.identityId !== identityId)
    fail('WRONG_IDENTITY'); return row; }
function selected(state: StudioState, identityId: string, input: unknown): Reference[] { return ids(input).map(id => owned(state.references, id, identityId)); }
const EMPTY: StudioState = { schema: 1, version: 0, identities: [], references: [], topics: [], projects: [], jobs: [] };
export class CreatorStore {
    readonly db: DatabaseSync;
    constructor(path: string) {
        if (path !== ':memory:')
            mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        this.db = new DatabaseSync(path);
        if (path !== ':memory:')
            chmodSync(path, 0o600);
        this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS studio (id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL); CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT NOT NULL);');
        this.db.prepare('INSERT OR IGNORE INTO studio VALUES (1,?)').run(JSON.stringify(EMPTY));
        if (this.read().schema !== 1)
            fail('SCHEMA_UNSUPPORTED');
    }
    read(): StudioState { return JSON.parse(this.db.prepare('SELECT document FROM studio WHERE id=1').get()!.document as string) as StudioState; }
    private save(state: StudioState): void { state.version++; const data = JSON.stringify(state); if (Buffer.byteLength(data) > 24 * 1024 * 1024)
        fail('LIMIT'); this.db.prepare('UPDATE studio SET document=? WHERE id=1').run(data); }
    interruptRunning(): void { this.db.exec('BEGIN IMMEDIATE'); try {
        const s = this.read();
        let changed = false;
        for (const j of s.jobs)
            if (j.status === 'running') {
                j.status = 'interrupted';
                j.error = 'INTERRUPTED';
                j.finished = now();
                changed = true;
            }
        if (changed)
            this.save(s);
        this.db.exec('COMMIT');
    }
    catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
    } }
    mutate(action: string, input: unknown): {
        id: string;
    } {
        const data = object(input), op = text(data.operationId, 80, true), digest = createHash('sha256').update(JSON.stringify({ action, data })).digest('hex');
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const previous = this.db.prepare('SELECT digest,result FROM operations WHERE id=?').get(op);
            if (previous) {
                if (previous.digest !== digest)
                    fail('OPERATION_CONFLICT');
                this.db.exec('COMMIT');
                return JSON.parse(previous.result as string) as {
                    id: string;
                };
            }
            const state = this.read();
            if (data.version !== state.version)
                fail('CONFLICT');
            const result = this.change(state, action, data);
            this.save(state);
            this.db.prepare('INSERT INTO operations VALUES (?,?,?)').run(op, digest, JSON.stringify(result));
            this.db.exec('COMMIT');
            return result;
        }
        catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
    private change(s: StudioState, action: string, d: RequestData): {
        id: string;
    } {
        if (action === 'identity.save') {
            const fields = profile(d.profile);
            if (d.id) {
                const i = byId(s.identities, d.id);
                if (d.baseRevision !== i.revision)
                    fail('STALE_PROFILE');
                Object.assign(i, fields, { revision: i.revision + 1 });
                return { id: i.id };
            }
            if (s.identities.length >= 50)
                fail('LIMIT');
            const i: Identity = { ...fields, id: randomUUID(), revision: 1, created: now() };
            s.identities.push(i);
            return { id: i.id };
        }
        const identity = byId(s.identities, d.identityId);
        if(action.startsWith('series.')) return seriesMutation(s,identity,action,d);
        if(action.startsWith('pipeline.')) return pipelineMutation(this.db, s, identity, action, d, (inner, data) => this.change(s, inner, data));
        if (action === 'reference.add') {
            if (s.references.filter(r => r.identityId === identity.id).length >= 200)
                fail('LIMIT');
            const ownership = d.ownership;
            if (ownership !== 'own' && ownership !== 'reference')
                fail('INVALID_INPUT');
            const r: Reference = { id: randomUUID(), identityId: identity.id, title: text(d.title, 200, true), content: text(d.content, 20000, true), url: sourceUrl(d.url), ownership, created: now() };
            s.references.push(r);
            return { id: r.id };
        }
        if (action === 'reference.remove') {
            const r = owned(s.references, d.id, identity.id);
            s.references = s.references.filter(item => item.id !== r.id);
            return { id: r.id };
        }
        if (action === 'topic.add') {
            if (s.topics.filter(t => t.identityId === identity.id).length >= 200)
                fail('LIMIT');
            const t: Topic = { id: randomUUID(), identityId: identity.id, title: text(d.title, 200, true), brief: text(d.brief, 5000), created: now() };
            s.topics.push(t);
            return { id: t.id };
        }
        if (action === 'project.create') {
            if (s.projects.filter(p => p.identityId === identity.id).length >= 100)
                fail('LIMIT');
            const format = d.format;
            if (!['xiaohongshu', 'article', 'video-script', 'youtube-video', 'x-post', 'x-thread'].includes(format as string))
                fail('INVALID_INPUT');
            const topic = owned(s.topics, d.topicId, identity.id), references = selected(s, identity.id, d.referenceIds);
            const p: Project = { id: randomUUID(), identityId: identity.id, title: topic.title, format: format as Project['format'], profile: structuredClone(identity), topic: structuredClone(topic), references: structuredClone(references), revisions: [], created: now() };
            s.projects.push(p);
            return { id: p.id };
        }
        if (action === 'project.derive') {
            const source = owned(s.projects, d.id, identity.id), draft = source.revisions.at(-1), plan = source.plans?.at(-1);
            if (!isXFormat(d.format as string)) fail('INVALID_INPUT');
            if (!draft) fail('EMPTY_DRAFT');
            if (d.baseRevision !== draft.id) fail('DRAFT_CONFLICT');
            if (d.basePlan !== (plan?.id ?? null)) fail('PLAN_CONFLICT');
            if (d.baseStoryboard !== (source.storyboards?.at(-1)?.id ?? null) || d.baseLayout !== (source.layouts?.at(-1)?.id ?? null)) fail('CONFLICT');
            if (s.projects.filter(p => p.identityId === identity.id).length >= 100) fail('LIMIT');
            const board = source.storyboards?.at(-1), pages = source.layouts?.at(-1);
            if (board && (board.draftId !== draft.id || board.planId !== plan?.id)) fail('STORYBOARD_CONFLICT');
            if (pages && !layoutCurrent(source)) fail('LAYOUT_CONFLICT');
            // Freeze the actual edited article/voice script, never an implicit model rewrite.
            const content = board ? (board.chapters?.length ? board.chapters.map(c => c.title + '\n' + (board.shots.some(s => s.chapterId === c.id) ? board.shots.filter(s => s.chapterId === c.id).map(s => s.narration).join('\n\n') : c.script)).join('\n\n') : board.shots.map(s => s.title + '\n' + s.narration).join('\n\n')) : pages ? pages.pages.map(p => p.title + '\n' + p.body).join('\n\n') : draft.content;
            const p: Project = { id: randomUUID(), identityId: identity.id, title: source.title, format: d.format as Project['format'], profile: structuredClone(source.profile), topic: structuredClone(source.topic), references: structuredClone(source.references), created: now(),
                revisions: [{ id: randomUUID(), content: text(content, 60000, true), created: now(), origin: 'manual', jobId: null }],
                plans: plan ? [{...structuredClone(plan), id: randomUUID(), created: now()}] : [],
                derivedFrom: {projectId:source.id,title:source.title,format:source.format,revisionId:draft.id,planId:plan?.id??null,storyboardId:board?.id??null,layoutId:pages?.id??null} };
            s.projects.push(p); return { id: p.id };
        }
        if (action === 'project.save') {
            const p = owned(s.projects, d.id, identity.id);
            if (d.baseRevision !== (p.revisions.at(-1)?.id ?? null))
                fail('DRAFT_CONFLICT');
            if (p.revisions.length >= 100)
                fail('LIMIT');
            const content = text(d.content, 60000, true);
            p.revisions.push({ id: randomUUID(), content, created: now(), origin: 'manual', jobId: null });
            return { id: p.id };
        }
        if(action==='project.publication') {
            const p=owned(s.projects,d.id,identity.id);
            if(d.key!==contentKey(p)||d.basePublication!==(p.publications?.at(-1)?.id??null))fail('CONFLICT');
            if((p.publications?.length??0)>=100)fail('LIMIT');
            const fields=publicationFields(d.fields);
            (p.publications??=[]).push({...fields,id:randomUUID(),key:contentKey(p),created:now(),confirmed:d.confirmed===true});
            return {id:p.id};
        }
        if (action === 'project.plan') {
            const p = owned(s.projects, d.id, identity.id);
            if (d.basePlan !== (p.plans?.at(-1)?.id ?? null)) fail('PLAN_CONFLICT');
            if ((p.plans?.length ?? 0) >= 100) fail('LIMIT');
            const research = text(d.research, 20000, true), outline = text(d.outline, 10000);
            (p.plans ??= []).push({ id: randomUUID(), research, outline, created: now() });
            return { id: p.id };
        }
        if (action === 'project.storyboard') {
            const p = owned(s.projects, d.id, identity.id), plan = p.plans?.at(-1), draft = p.revisions.at(-1);
            if (!plan?.outline) fail('PLAN_REQUIRED');
            if (!draft) fail('EMPTY_DRAFT');
            if (d.baseRevision !== draft.id) fail('DRAFT_CONFLICT');
            if (d.basePlan !== plan.id) fail('PLAN_CONFLICT');
            if (d.baseStoryboard !== (p.storyboards?.at(-1)?.id ?? null)) fail('STORYBOARD_CONFLICT');
            if ((p.storyboards?.length ?? 0) >= 100) fail('LIMIT');
            const fields = storyboard(d.storyboard, p);
            (p.storyboards ??= []).push({ ...fields, id: randomUUID(), draftId: draft.id, planId: plan.id, created: now(), origin: 'manual', jobId: null });
            return { id: p.id };
        }
        if (action === 'project.layout') {
            const p = owned(s.projects, d.id, identity.id), plan = p.plans?.at(-1), draft = p.revisions.at(-1);
            if (!plan?.outline) fail('PLAN_REQUIRED'); if (!draft) fail('EMPTY_DRAFT');
            if (d.baseRevision !== draft.id) fail('DRAFT_CONFLICT'); if (d.basePlan !== plan.id) fail('PLAN_CONFLICT');
            if (d.baseLayout !== (p.layouts?.at(-1)?.id ?? null)) fail('LAYOUT_CONFLICT');
            if ((p.layouts?.length ?? 0) >= 100) fail('LIMIT');
            (p.layouts ??= []).push({ ...layout(d.layout,p), id:randomUUID(), draftId:draft.id, planId:plan.id, created:now(),origin:'manual',jobId:null }); return {id:p.id};
        }
        if (action === 'project.review') {
            const p = owned(s.projects, d.id, identity.id), plan = p.plans?.at(-1), revision = p.revisions.at(-1);
            if (!plan?.research || !plan.outline) fail('PLAN_REQUIRED');
            if (!revision) fail('EMPTY_DRAFT');
            if (d.baseRevision !== revision.id) fail('DRAFT_CONFLICT');
            if (d.basePlan !== plan.id) fail('PLAN_CONFLICT');
            if (isVideoFormat(p.format) && !storyboardComplete(p)) fail('STORYBOARD_REQUIRED');
            const storyboardId = isVideoFormat(p.format) ? p.storyboards!.at(-1)!.id : null;
            if (storyboardId && d.baseStoryboard !== storyboardId) fail('STORYBOARD_CONFLICT');
            if (p.layouts?.length && (!layoutCurrent(p) || d.baseLayout !== p.layouts.at(-1)?.id)) fail('LAYOUT_CONFLICT');
            if (isXFormat(p.format) && !xReady(p)) fail('X_POSTS_INVALID');
            const checks = object(d.checks);
            if (checks.facts !== true || checks.sources !== true || checks.voice !== true) fail('REVIEW_REQUIRED');
            if ((p.reviews?.length ?? 0) >= 100) fail('LIMIT');
            (p.reviews ??= []).push({ id: randomUUID(), revisionId: revision.id, planId: plan.id, storyboardId, layoutId:p.layouts?.at(-1)?.id??null, checks: { facts: true, sources: true, voice: true }, note: text(d.note, 5000), created: now() });
            return { id: p.id };
        }
        if (action === 'job.start') {
            if (s.jobs.some(j => j.status === 'running'))
                fail('BUSY');
            if (s.jobs.length >= 500)
                fail('LIMIT');
            const kind = d.kind;
            if (kind !== 'style' && kind !== 'topics' && kind !== 'draft' && kind !== 'storyboard' && kind !== 'layout' && kind !== 'creative' && kind !== 'script')
                fail('INVALID_INPUT');
            const project = kind === 'draft' || kind === 'storyboard' || kind === 'layout' || kind === 'creative' || kind === 'script' ? owned(s.projects, d.projectId, identity.id) : undefined;
            // The creative stage works from the brief, so it runs before any plan exists.
            if (kind !== 'creative' && project && (!project.plans?.at(-1)?.research || !project.plans.at(-1)?.outline)) fail('PLAN_REQUIRED');
            if (kind === 'storyboard' && !isVideoFormat(project?.format)) fail('VIDEO_ONLY');
            if (kind === 'layout' && isVideoFormat(project?.format)) fail('INVALID_LAYOUT');
            if ((kind === 'storyboard' || kind === 'layout') && !project?.revisions.length) fail('EMPTY_DRAFT');
            const references = project?.references ?? selected(s, identity.id, d.referenceIds);
            if (kind === 'style' && !references.length)
                fail('REFERENCES_REQUIRED');
            const chapterId = kind === 'storyboard' && project?.format === 'youtube-video' ? text(d.chapterId, 80, true) : undefined;
            if (chapterId && !project?.storyboards?.at(-1)?.chapters?.some(c => c.id === chapterId)) fail('CHAPTER_REQUIRED');
            const effective = project?.profile ?? identity, brief = text(d.brief, 5000);
            const j: Job = { id: randomUUID(), identityId: identity.id, projectId: project?.id ?? null, kind, status: 'running', prompt: prompt(kind, effective, references, brief, project, chapterId, d.pipeline as PipelineInput | undefined), result: '', error: '', provider: text(d.provider, 150, true), model: text(d.model, 200, true), referenceIds: references.map(r => r.id), profileRevision: effective.revision, adopted: false, created: now(), finished: null };
            if (chapterId) j.chapterId = chapterId;
            if (project) {
                j.baseLayout = project.layouts?.at(-1)?.id ?? null;
                j.baseStoryboard = project.storyboards?.at(-1)?.id ?? null;
                j.baseRevision = project.revisions.at(-1)?.id ?? null;
                j.planId = project.plans?.at(-1)?.id ?? null;
            }
            if (j.prompt.length > 80000)
                fail('INPUT_LIMIT');
            s.jobs.push(j);
            return { id: j.id };
        }
        if (action === 'job.adopt') {
            const j = owned(s.jobs, d.id, identity.id);
            if (j.status !== 'completed' || j.adopted)
                fail('INVALID_JOB');
            if (j.kind === 'style') {
                if (identity.revision !== j.profileRevision)
                    fail('STALE_PROFILE');
                identity.style = j.result;
                identity.revision++;
            }
            else if (j.kind === 'draft' || j.kind === 'storyboard' || j.kind === 'layout') {
                const p = owned(s.projects, j.projectId, identity.id);
                if (j.baseRevision === undefined || j.baseRevision !== (p.revisions.at(-1)?.id ?? null)) fail('DRAFT_CONFLICT');
                if (j.planId === undefined || j.planId !== (p.plans?.at(-1)?.id ?? null)) fail('PLAN_CONFLICT');
                if (j.kind === 'layout') {
                    if (j.baseLayout !== (p.layouts?.at(-1)?.id ?? null)) fail('LAYOUT_CONFLICT');
                    if ((p.layouts?.length ?? 0) >= 100) fail('LIMIT');
                    (p.layouts ??= []).push({...parseLayout(j.result,p),id:randomUUID(),draftId:j.baseRevision!,planId:j.planId!,created:now(),origin:'model',jobId:j.id});
                } else if (j.kind === 'storyboard') {
                    if (j.baseStoryboard !== (p.storyboards?.at(-1)?.id ?? null)) fail('STORYBOARD_CONFLICT');
                    if ((p.storyboards?.length ?? 0) >= 100) fail('LIMIT');
                    const fields = j.chapterId ? parseChapterStoryboard(j.result, p, j.chapterId) : parseStoryboard(j.result, p);
                    (p.storyboards ??= []).push({ ...fields, id: randomUUID(), draftId: j.baseRevision!, planId: j.planId!, created: now(), origin: 'model', jobId: j.id });
                } else {
                    if (p.revisions.length >= 100) fail('LIMIT');
                    p.revisions.push({ id: randomUUID(), content: j.result, origin: 'model', jobId: j.id, created: now() });
                }
            }
            else
                fail('INVALID_JOB');
            j.adopted = true;
            return { id: j.id };
        }
        return fail('UNKNOWN_ACTION');
    }
    finish(id: string, status: Job['status'], result = '', error = ''): void {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const s = this.read(), job = byId(s.jobs, id);
            if (job.status === 'running') {
                job.status = status;
                job.result = result;
                job.error = error;
                job.finished = now();
                this.save(s);
            }
            this.db.exec('COMMIT');
        }
        catch (e) {
            this.db.exec('ROLLBACK');
            throw e;
        }
    }
    close(): void { this.db.close(); }
}

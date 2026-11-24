import type { LayoutRevision } from './layout.ts';
export type Format = 'xiaohongshu' | 'article' | 'video-script' | 'youtube-video' | 'x-post' | 'x-thread' | 'promo-video';
export function isXFormat(format: string | undefined): boolean { return format === 'x-post' || format === 'x-thread'; }
export function isVideoFormat(format: string | undefined): boolean { return format === 'video-script' || format === 'youtube-video' || format === 'promo-video'; }
export type JobKind = 'style' | 'topics' | 'draft' | 'storyboard' | 'layout' | 'creative' | 'script';
export interface Profile {
    name: string;
    positioning: string;
    audience: string;
    tone: string;
    boundaries: string;
    platform: string;
    style: string;
}
export interface Identity extends Profile {
    id: string;
    revision: number;
    created: string;
}
export interface Reference {
    id: string;
    identityId: string;
    title: string;
    url: string;
    content: string;
    ownership: 'own' | 'reference';
    created: string;
}
export interface Topic {
    id: string;
    identityId: string;
    title: string;
    brief: string;
    created: string;
}
export interface Revision {
    id: string;
    content: string;
    created: string;
    origin: 'manual' | 'model';
    jobId: string | null;
}
export interface Project {
    publications?:import('./publication.ts').PublicationRevision[];
    id: string;
    identityId: string;
    title: string;
    format: Format;
    videoPlatform?: import('./series.ts').VideoPlatform;
    series?: import('./series.ts').SeriesBinding;
    profile: Identity;
    topic: Topic;
    references: Reference[];
    revisions: Revision[];
    plans?: ProjectPlan[];
    reviews?: ProjectReview[];
    storyboards?: StoryboardRevision[];
    layouts?: LayoutRevision[];
    derivedFrom?: { projectId: string; title: string; format: Format; revisionId: string; planId: string | null; storyboardId: string | null; layoutId: string | null };
    created: string;
}
export interface ProjectPlan {
    id: string;
    research: string;
    outline: string;
    created: string;
}
export interface ProjectReview {
    id: string;
    revisionId: string;
    planId: string;
    storyboardId?: string | null;
    layoutId?: string | null;
    checks: { facts: true; sources: true; voice: true };
    note: string;
    created: string;
}
export type VideoStyle = 'news-explainer' | 'talking-head' | 'documentary' | 'animation' | 'custom';
export interface Chapter { id: string; title: string; script: string; targetSeconds: number }
export interface Publication { title: string; description: string; tags: string; thumbnailText: string }
export interface Shot {
    chapterId?: string;
    id: string;
    title: string;
    durationSeconds: number;
    narration: string;
    visual: string;
    subtitle: string;
    prompt: string;
    sourceIds: string[];
}
export interface Storyboard {
    chapters?: Chapter[];
    publication?: Publication;
    template?: import('./video-templates.ts').VideoTemplateRef;
    aspectRatio: '9:16' | '16:9' | '1:1';
    fps: 24 | 25 | 30 | 60;
    style: VideoStyle;
    continuity: string;
    musicDirection: string;
    shots: Shot[];
}
export interface StoryboardRevision extends Storyboard {
    id: string;
    draftId: string;
    planId: string;
    created: string;
    origin: 'manual' | 'model';
    jobId: string | null;
}
export interface Job {
    chapterId?: string;
    id: string;
    identityId: string;
    projectId: string | null;
    kind: JobKind;
    status: 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
    prompt: string;
    result: string;
    error: string;
    provider: string;
    model: string;
    referenceIds: string[];
    profileRevision: number;
    baseRevision?: string | null;
    planId?: string | null;
    baseStoryboard?: string | null;
    baseLayout?: string | null;
    adopted: boolean;
    created: string;
    finished: string | null;
}
export interface StudioState {
    schema: 1;
    series?: import('./series.ts').ContentSeries[];
    version: number;
    identities: Identity[];
    references: Reference[];
    topics: Topic[];
    projects: Project[];
    jobs: Job[];
}
export interface ModelOption {
    provider: string;
    providerName: string;
    model: string;
    name: string;
}
export type RequestData = Record<string, unknown>;
export class StudioError extends Error {
}
export function fail(code: string): never { throw new StudioError(code); }
export function object(value: unknown): RequestData { if (!value || typeof value !== 'object' || Array.isArray(value))
    fail('INVALID_INPUT'); return value as RequestData; }
export function text(value: unknown, max = 5000, required = false): string { if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    fail('INVALID_INPUT'); return value.trim(); }
export function ids(value: unknown): string[] { if (!Array.isArray(value) || value.length > 10 || value.some(id => typeof id !== 'string' || id.length > 80) || new Set(value).size !== value.length)
    fail('INVALID_INPUT'); return value as string[]; }
export function profile(value: unknown): Profile { const p = object(value); return { name: text(p.name, 80, true), positioning: text(p.positioning, 2000), audience: text(p.audience, 2000), tone: text(p.tone, 2000), boundaries: text(p.boundaries, 2000), platform: text(p.platform, 80, true), style: text(p.style, 20000) }; }
export function sourceUrl(value: unknown): string { const raw = text(value, 2000); if (!raw)
    return ''; let url: URL; try {
    url = new URL(raw);
}
catch {
    return fail('INVALID_URL');
} if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    return fail('INVALID_URL'); url.hash = ''; for (const key of [...url.searchParams.keys()])
    if (/token|cookie|session|sign|auth|key/i.test(key))
        url.searchParams.delete(key); return url.href; }

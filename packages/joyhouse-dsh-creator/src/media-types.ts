import { isVideoFormat } from './contracts.ts';
import type { Project } from './contracts.ts';
import { layoutCurrent } from './layout.ts';
import { storyboardCurrent } from './storyboard.ts';
export interface LibraryAsset { id: string; kind: 'music' | 'logo'; name: string; mime: string; bytes: number; duration: number; created: string }
export interface LogoPlacement { assetId: string; position: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'; width: number; opacity: number }
export interface MediaAsset {
    chapterId?: string;
    chapters?: {id:string;title:string;seconds:number}[];
    id: string;
    kind: 'image' | 'video' | 'audio' | 'render';
    mime: string;
    bytes: number;
    slot: string;
    key: string;
    origin: string;
    prompt: string;
    created: string;
    duration: number;
    recipe?: string;
}
export interface MediaJob {
    chapterId?: string;
    progress?: {completed:number;total:number;cached:number};
    generation?: import('./media-options.ts').GenerationSpec;
    /** The stored image asset sent as the video's first frame, when the model supports one. */
    firstFrame?: string;
    inputDigest?:string;
    id: string;
    kind: 'image' | 'video' | 'cards' | 'voice' | 'render';
    status: 'running' | 'waiting' | 'completed' | 'failed' | 'unknown' | 'cancelled';
    slot: string;
    key: string;
    prompt: string;
    taskId: string | null;
    error: string;
    created: string;
    config?: {
        credentialId?: string;
        originAddress?: string;
        mode?: 'cloud' | 'custom';
        authorization?: 'account';
        protocol?: 'aiai-v1' | 'openai-media-v1';
        baseUrl: string;
        imageModel: string;
        videoModel: string;
    };
    assets: string[];
}
export interface VoiceTiming { start:number;end:number;offset:number;gain:number;fit:boolean }
export interface MediaState {
    version: number;
    currentRecipe?: string;
    chapterRecipes?: Record<string,string>;
    logo?: LogoPlacement;
    assets: MediaAsset[];
    jobs: MediaJob[];
    bindings: Record<string, {
        visual?: string;
        voice?: string;
        voiceTiming?:VoiceTiming;
    }>;
    music: string | null;
    volume: number;
}
export interface MediaSlot {
    id: string;
    title: string;
    body: string;
    prompt: string;
    duration: number;
    subtitle: string;
}
export function contentKey(p: Project): string { return [p.revisions.at(-1)?.id, p.plans?.at(-1)?.id, isVideoFormat(p.format) ? p.storyboards?.at(-1)?.id : p.layouts?.at(-1)?.id].join(':'); }
export function mediaSlots(p: Project): MediaSlot[] { if (isVideoFormat(p.format))
    return storyboardCurrent(p) ? p.storyboards!.at(-1)!.shots.map(s => ({ id: s.id, title: s.title, body: s.narration, prompt: s.prompt, duration: s.durationSeconds, subtitle: s.subtitle })) : []; return layoutCurrent(p) ? p.layouts!.at(-1)!.pages.map(s => ({ id: s.id, title: s.title, body: s.body, prompt: s.imagePrompt, duration: 0, subtitle: '' })) : []; }
export const emptyMedia = (): MediaState => ({ version: 0, assets: [], jobs: [], bindings: {}, music: null, volume: 0.12 });

// Compare against the asset's immutable storyboard snapshot. Editing another chapter does not discard this shot.
export function assetCurrent(p: Project, a: MediaAsset | undefined): boolean {
    if (!a) return false;
    if (a.key === contentKey(p)) return true;
    if (p.format !== 'youtube-video' || a.kind === 'render' || !storyboardCurrent(p)) return false;
    const current=p.storyboards!.at(-1)!, previous=p.storyboards!.find(b=>`${b.draftId}:${b.planId}:${b.id}`===a.key);
    if (!previous || previous.draftId!==current.draftId || previous.planId!==current.planId) return false;
    const snapshot=(b:typeof current)=>{const shot=b.shots.find(s=>s.id===a.slot);return shot?JSON.stringify([shot,b.aspectRatio,b.fps,b.style,b.continuity,b.template]):null;};
    const before=snapshot(previous); return before!==null && before===snapshot(current);
}

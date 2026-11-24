import { videoMaxSeconds } from './series.ts';
import type { Project } from './contracts.ts';
import { isVideoFormat } from './contracts.ts';
import { assetCurrent, mediaSlots, type MediaState } from './media-types.ts';
import { storyboardCurrent } from './storyboard.ts';
import { voiceDuration } from './voice.ts';

export function renderReadiness(project: Project, state: MediaState, chapterId?: string) {
    const board = project.storyboards?.at(-1);
    const slots = mediaSlots(project).filter(s => !chapterId || board?.shots.some(x => x.id === s.id && x.chapterId === chapterId));
    const emptyChapters = (board?.chapters ?? []).filter(c => (!chapterId || c.id === chapterId) && !board?.shots.some(s => s.chapterId === c.id));
    let missingVisuals = 0, staleVoices = 0, frames = 0;
    for (const slot of slots) {
        const binding = state.bindings[slot.id];
        const visual = state.assets.find(a => a.id === binding?.visual);
        const voice = state.assets.find(a => a.id === binding?.voice);
        if (!assetCurrent(project, visual)) missingVisuals++;
        if (binding?.voice && !assetCurrent(project, voice)) staleVoices++;
        const duration = voice ? voiceDuration(slot.duration, voice.duration, binding?.voiceTiming) : slot.duration;
        frames += Math.ceil(duration * (board?.fps ?? 30));
    }
    const seconds = frames / (board?.fps ?? 30), limit = videoMaxSeconds(project,true);
    const reason: 'STORYBOARD_REQUIRED'|'CHAPTER_REQUIRED'|'CHAPTER_INCOMPLETE'|'VISUAL_REQUIRED'|'MEDIA_STALE'|'VIDEO_DURATION_LIMIT'|null = !isVideoFormat(project.format) || !storyboardCurrent(project) ? 'STORYBOARD_REQUIRED'
        : chapterId && !board?.chapters?.some(c => c.id === chapterId) ? 'CHAPTER_REQUIRED'
        : emptyChapters.length || !slots.length ? 'CHAPTER_INCOMPLETE'
        : missingVisuals ? 'VISUAL_REQUIRED' : staleVoices ? 'MEDIA_STALE'
        : seconds > limit ? 'VIDEO_DURATION_LIMIT' : null;
    return { ready: reason === null, reason, seconds, limit, missingVisuals, staleVoices, emptyChapters };
}

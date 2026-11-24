import { videoMaxSeconds, videoPolicy } from './series.ts';
import { isVideoFormat } from './contracts.ts';
import { videoTemplate, type VideoTemplateRef } from './video-templates.ts';
import { fail, object, text, ids } from './contracts.ts';
import type { Project, Storyboard, VideoStyle } from './contracts.ts';

export const VIDEO_STYLES: VideoStyle[] = ['news-explainer', 'talking-head', 'documentary', 'animation', 'custom'];

export function storyboard(value: unknown, project: Project): Storyboard {
    if (!isVideoFormat(project.format)) fail('VIDEO_ONLY');
    const b = object(value), long = project.format === 'youtube-video';
    const chapters = long ? readChapters(b.chapters) : undefined;
    if (long && b.aspectRatio !== '16:9') fail('INVALID_STORYBOARD');
    if (!['9:16', '16:9', '1:1'].includes(b.aspectRatio as string) || ![24, 25, 30, 60].includes(b.fps as number) || !VIDEO_STYLES.includes(b.style as VideoStyle)) fail('INVALID_STORYBOARD');
    if (!Array.isArray(b.shots) || (!long && !b.shots.length) || b.shots.length > (long ? 180 : 30)) fail('INVALID_STORYBOARD');
    const shots = b.shots.map(value => {
        const s = object(value), id = text(s.id, 80, true);
        if (['__proto__','prototype','constructor'].includes(id) || !/^[a-zA-Z0-9_-]+$/.test(id) || !Number.isInteger(s.durationSeconds) || (s.durationSeconds as number) < 1 || (s.durationSeconds as number) > 60) fail('INVALID_STORYBOARD');
        const sourceIds = ids(s.sourceIds);
        if (sourceIds.some(id => !project.references.some(r => r.id === id))) fail('INVALID_STORYBOARD');
        const chapterId = long ? text(s.chapterId, 80, true) : undefined;
        if (long && !chapters!.some(c => c.id === chapterId)) fail('CHAPTER_REQUIRED');
        return { ...(chapterId ? {chapterId} : {}), id, title: text(s.title, 120, true), durationSeconds: s.durationSeconds as number, narration: text(s.narration, 1500), visual: text(s.visual, 2000, true), subtitle: text(s.subtitle, 600), prompt: text(s.prompt, 3000, true), sourceIds };
    });
    if (project.videoPlatform && shots.reduce((sum,s)=>sum+s.durationSeconds,0)>videoMaxSeconds(project)) fail('VIDEO_DURATION_LIMIT');
    if (new Set(shots.map(s => s.id)).size !== shots.length || shots.reduce((sum, s) => sum + s.durationSeconds, 0) > videoMaxSeconds(project)) fail('INVALID_STORYBOARD');
    if (long) { const order = shots.map(s => chapters!.findIndex(c => c.id === s.chapterId)); if (order.some((n,i) => i > 0 && n < order[i-1]!)) fail('CHAPTER_ORDER'); }
    const result: Storyboard = { ...(chapters ? {chapters} : {}), aspectRatio: b.aspectRatio as Storyboard['aspectRatio'], fps: b.fps as Storyboard['fps'], style: b.style as VideoStyle, continuity: text(b.continuity, 2000), musicDirection: text(b.musicDirection, 1000), shots };
    if (long && b.publication !== undefined) { const p = object(b.publication); result.publication = {title:text(p.title,100,true),description:text(p.description,5000),tags:text(p.tags,500),thumbnailText:text(p.thumbnailText,120)}; }
    if (b.template !== undefined) { const preset = videoTemplate(b.template as VideoTemplateRef)!; result.template = { id: preset.id, version: preset.version }; }
    if (JSON.stringify(result).length > (long ? 500000 : 60000)) fail('INPUT_LIMIT');
    return result;
}

export function parseStoryboard(output: string, project: Project): Storyboard {
    try {
        const raw = output.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/, '$1');
        return storyboard(JSON.parse(raw), project);
    } catch { return fail('INVALID_STORYBOARD'); }
}

export function storyboardCurrent(project: Project): boolean {
    const board = project.storyboards?.at(-1);
    return !!board && board.draftId === project.revisions.at(-1)?.id && board.planId === project.plans?.at(-1)?.id;
}

export function productionPackage(project: Project): { json: string; srt: string } {
    if (!storyboardCurrent(project)) fail('STORYBOARD_REQUIRED');
    const board = project.storyboards!.at(-1)!;
    let from = 0, cue = 0;
    const subtitles: string[] = [];
    function timestamp(frame: number): string {
        const ms = Math.round(frame * 1000 / board.fps);
        return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
    }
    const shots = board.shots.map(shot => {
        const fromFrame = from, durationInFrames = shot.durationSeconds * board.fps;
        from += durationInFrames;
        // SRT contains plain text and estimated whole-shot cues, not measured speech alignment.
        const caption = shot.subtitle.replace(/-->/g, '→').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/[\r\n]+/g, ' ').trim();
        if (caption) subtitles.push(`${++cue}\n${timestamp(fromFrame)} --> ${timestamp(from)}\n${caption}`);
        return { ...shot, fromFrame, durationInFrames };
    });
    return {
        json: JSON.stringify({ schema: 'joyhouse.video-plan.v1', status: 'planning-only', subtitleTiming: 'estimated-per-shot', projectId: project.id, title: project.title, profileRevision: project.profile.revision, ...(project.videoPlatform?{platform:project.videoPlatform,durationPolicy:videoPolicy(project)}:{}), ...(project.series?{series:{id:project.series.seriesId,seasonId:project.series.seasonId,episodeId:project.series.episodeId,revisionId:project.series.revisionId,title:project.series.snapshot.seriesTitle,seasonTitle:project.series.snapshot.seasonTitle,episodeNumber:project.series.snapshot.episodeNumber,coverLabel:project.series.snapshot.coverLabel}}:{}), draftId: board.draftId, planId: board.planId, storyboardId: board.id, aspectRatio: board.aspectRatio, fps: board.fps, style: board.style, template: board.template, continuity: board.continuity, musicDirection: board.musicDirection, ...(board.chapters ? {chapters:board.chapters.map(c=>({...c,fromFrame:shots.find(s=>s.chapterId===c.id)?.fromFrame})),publication:board.publication} : {}), durationInFrames: from, shots, references: project.references.map(r => ({ id: r.id, title: r.title, url: r.url })) }, null, 2),
        srt: subtitles.join('\n\n') + (subtitles.length ? '\n' : ''),
    };
}

export const STORYBOARD_TASK = `将已保存稿件整理为可编辑视频分镜，或按本次反馈修改已有分镜。只输出一个 JSON 对象，不输出 Markdown 正文。结构：{"aspectRatio":"9:16","fps":30,"style":"news-explainer","continuity":"全片主体、配色、场景连续性要求","musicDirection":"配乐方向（不声称已制作音乐）","shots":[{"id":"shot-1","title":"镜头标题","durationSeconds":8,"narration":"口播","visual":"画面设计","subtitle":"字幕","prompt":"主体、动作、环境、景别、运镜、光线；不在画面中生成字幕","sourceIds":[]}]}。画幅可选 9:16/16:9/1:1，fps 可选 24/25/30/60，style 可选 news-explainer/talking-head/documentary/animation/custom。1–30 个镜头，每镜整数 1–60 秒，总时长不超过 600 秒。id 用英文字母数字或连字符且不重复，修改时保留原镜头 id。sourceIds 只可用本项目参考资料 id，分析建议可留空。每镜一个主要动作；保持主体与视觉连续性，字幕交给后期。不得生成虚假实测、采访或用户肖像事实。若当前分镜包含 template，请保留其 id 与 version；内置版本为 professional-news / ai-deep-dive / product-walkthrough，version 均为 1。这里只生成制作计划，不能声称已有图片、音频或视频。`;

function readChapters(value: unknown): import('./contracts.ts').Chapter[] {
    if (!Array.isArray(value) || !value.length || value.length > 20) fail('CHAPTER_REQUIRED');
    const result = value.map(v => { const c=object(v), id=text(c.id,60,true); if (!/^[a-zA-Z0-9_-]+$/.test(id) || ['__proto__','constructor','prototype'].includes(id) || !Number.isInteger(c.targetSeconds) || Number(c.targetSeconds)<10 || Number(c.targetSeconds)>600) fail('INVALID_STORYBOARD'); return {id,title:text(c.title,120,true),script:text(c.script,8000),targetSeconds:Number(c.targetSeconds)}; });
    if (new Set(result.map(c=>c.id)).size !== result.length || result.reduce((n,c)=>n+c.targetSeconds,0)>1800) fail('INVALID_STORYBOARD');
    return result;
}
export function storyboardComplete(project: Project): boolean {
    if (!storyboardCurrent(project)) return false;
    const b=project.storyboards!.at(-1)!;
    return b.shots.length>0 && (project.format!=='youtube-video' || !!b.chapters?.length && b.chapters.every(c=>b.shots.some(s=>s.chapterId===c.id)));
}
// Only the requested chapter can be replaced; other chapters and publication settings are immutable here.
export function parseChapterStoryboard(output: string, project: Project, chapterId: string): Storyboard {
    const b=project.storyboards?.at(-1), chapter=b?.chapters?.find(c=>c.id===chapterId);
    if (!b || !chapter || project.format!=='youtube-video') fail('CHAPTER_REQUIRED');
    let raw: Record<string,unknown>;
    try { raw=object(JSON.parse(output.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/, '$1'))); } catch { return fail('INVALID_STORYBOARD'); }
    if (!Array.isArray(raw.shots) || !raw.shots.length || raw.shots.length>30) fail('INVALID_STORYBOARD');
    const shots=raw.shots.map((v,i)=>({...object(v),id:`${chapterId}-shot-${i+1}`,chapterId}));
    return storyboard({...b,shots:b.chapters!.flatMap<unknown>(c=>c.id===chapterId?shots:b.shots.filter(s=>s.chapterId===c.id))},project);
}
export const CHAPTER_TASK = `仅为指定章节生成分镜 JSON：{"shots":[{"title":"镜头标题","durationSeconds":30,"narration":"完整口播","visual":"画面设计","subtitle":"简短字幕","prompt":"图片或短素材提示词","sourceIds":[]}]}。1–30个镜头，每镜整数1–60秒。按该章节脚本和目标时长组织，预计语速与口播长度相符；整个章节建议分段生成素材，不能声称单个AI视频素材有几分钟。保留其他章节，不输出其他章节。只能引用给定来源，禁止编造实测和采访。`;

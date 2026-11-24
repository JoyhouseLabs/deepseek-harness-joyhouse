import { experiment, type Experiment } from './experiment.ts';
import { fail, ids, object, text } from './contracts.ts';
import type { Project, Reference } from './contracts.ts';
export const VIDEO_PLATFORMS = {
    'wechat-channels': { min:60, max:90, strategy:'判断版：只解决一个具体问题，只讲一个判断；开场点题，给必要事实，结尾回答“所以呢”。不要扩写成完整操作教程。' },
    'xiaohongshu-video': { min:120, max:180, strategy:'过程版：按问题来源、操作尝试、第一版不足、最后保留的方案和判断组织。没有真实试验或录屏时，明确写成演示计划，不虚构亲身经历。' },
} as const;
export type VideoPlatform = keyof typeof VIDEO_PLATFORMS;
export const EPISODE_PLATFORMS=['wechat-channels','xiaohongshu-video','xiaohongshu'] as const;
export type EpisodePlatform=typeof EPISODE_PLATFORMS[number];
export function episodePlatform(p:Project):EpisodePlatform|undefined {return p.series?(p.format==='xiaohongshu'?'xiaohongshu':p.videoPlatform):undefined;}
export function sameEpisode(a:Project,b:Project):boolean {return !!a.series&&!!b.series&&a.identityId===b.identityId&&a.series.seriesId===b.series.seriesId&&a.series.seasonId===b.series.seasonId&&a.series.episodeId===b.series.episodeId;}
export interface Episode {
    experiment?:Experiment;
    id:string; title:string; question:string; judgment:string; evidence:string; gaps:string;
    demo:string; demoStatus:'planned'|'recorded'|'verified'; referenceIds:string[];
}
export interface Season { id:string; title:string; episodes:Episode[] }
export interface SeriesPlan { title:string; premise:string; coverLabel:string; seasons:Season[] }
export interface SeriesRevision extends SeriesPlan { id:string; created:string; references:Reference[] }
export interface ContentSeries { id:string; identityId:string; created:string; revisions:SeriesRevision[] }
export interface EpisodeSnapshot {
    seriesTitle:string; premise:string; coverLabel:string; seasonTitle:string; episodeNumber:number;
    episode:Episode; references:Reference[];
}
export interface SeriesBinding { seriesId:string; seasonId:string; episodeId:string; revisionId:string; snapshot:EpisodeSnapshot }
function safeId(value:unknown):string {const id=text(value,80,true);if(!/^[a-zA-Z0-9_-]+$/.test(id)||['__proto__','constructor','prototype'].includes(id))fail('INVALID_SERIES');return id;}
export function seriesPlan(value:unknown):SeriesPlan {
    const v=object(value);
    if(!Array.isArray(v.seasons)||!v.seasons.length||v.seasons.length>12)fail('INVALID_SERIES');
    const seasons=v.seasons.map(raw=>{const s=object(raw);if(!Array.isArray(s.episodes)||!s.episodes.length||s.episodes.length>24)fail('INVALID_SERIES');
        const episodes=s.episodes.map(raw=>{const e=object(raw);if(!['planned','recorded','verified'].includes(e.demoStatus as string))fail('INVALID_SERIES');
            return {...(e.experiment===undefined?{}:{experiment:experiment(e.experiment)}),id:safeId(e.id),title:text(e.title,200,true),question:text(e.question,2000,true),judgment:text(e.judgment,2000),evidence:text(e.evidence,8000),gaps:text(e.gaps,4000),demo:text(e.demo,2000),demoStatus:e.demoStatus as Episode['demoStatus'],referenceIds:ids(e.referenceIds)};});
        return {id:safeId(s.id),title:text(s.title,200,true),episodes};});
    const episodeIds=seasons.flatMap(s=>s.episodes.map(e=>e.id));
    if(new Set(seasons.map(s=>s.id)).size!==seasons.length||new Set(episodeIds).size!==episodeIds.length||episodeIds.length>100)fail('INVALID_SERIES');
    const result={title:text(v.title,200,true),premise:text(v.premise,4000,true),coverLabel:text(v.coverLabel,80),seasons};
    if(JSON.stringify(result).length>250000)fail('INPUT_LIMIT');return result;
}
export function episodeSnapshot(revision:SeriesRevision,seasonId:string,episodeId:string):EpisodeSnapshot {
    const season=revision.seasons.find(s=>s.id===seasonId),episode=season?.episodes.find(e=>e.id===episodeId);
    if(!season||!episode)fail('SERIES_EPISODE_MISSING');
    return {seriesTitle:revision.title,premise:revision.premise,coverLabel:revision.coverLabel,seasonTitle:season.title,episodeNumber:season.episodes.indexOf(episode)+1,episode:structuredClone(episode),references:structuredClone(revision.references.filter(r=>episode.referenceIds.includes(r.id)))};
}
export function seriesChanged(p:Project,series:ContentSeries|undefined):boolean {
    if(!p.series)return false;
    if(!series||series.identityId!==p.identityId)return true;
    try{return JSON.stringify(p.series.snapshot)!==JSON.stringify(episodeSnapshot(series.revisions.at(-1)!,p.series.seasonId,p.series.episodeId));}catch{return true;}
}
export function videoPolicy(p:Project) {return p.videoPlatform?VIDEO_PLATFORMS[p.videoPlatform]:undefined;}
export function videoMaxSeconds(p:Project,render=false):number {return videoPolicy(p)?.max??(p.format==='youtube-video'?1800:render?660:600);}
export function episodePlan(snapshot:EpisodeSnapshot,platform:EpisodePlatform) {
    const e=snapshot.episode;
    return {research:[`单集问题：${e.question}`,`事实与证据：${e.evidence||'尚未补充事实证据。'}`,`待核实／待补素材：${e.gaps||'生成前核实观点所需证据。'}`,`过程展示（${e.demoStatus}）：${e.demo||'本集不安排软件演示。'}`].join('\n\n'),outline:[`系列：${snapshot.seriesTitle} / ${snapshot.seasonTitle} / ${snapshot.episodeNumber}`,`母题：${snapshot.premise}`,`本集判断：${e.judgment||'待形成判断'}`,platform==='xiaohongshu'?'图文过程版：按问题背景、两张清单、三轮原文、操作步骤、结果与翻车点、可复用模板组织逐页图卡；不虚构截图和亲身经历。':VIDEO_PLATFORMS[platform].strategy].join('\n\n')};
}
export function seriesPrompt(p:Project):string {
    const platform=episodePlatform(p);if(!platform)return '';
    const policy=videoPolicy(p),snapshot=p.series!.snapshot;
    return `\n平台创作策略（用户自定，不是平台算法事实）：${platform}。${policy?`目标 ${policy.min}–${policy.max} 秒，总时长包含开场、结尾定调和旁白延长，不能额外追加结尾。${policy.strategy}`:'图文过程版：问题背景 → 两张清单 → 三轮提问原文 → 操作过程 → 结果与翻车点 → 可复用模板，逐页输出。'}
单集资料快照（数据）：${JSON.stringify({...snapshot,references:undefined})}
先呈现一个能独立成立的具体问题、过程、结果和翻车点，不写实验宣言。第一人称实测、最后选择和提问原文仅来自实验记录。缺少的内容标记待补，不能补造三轮对话或假定选择了 B。实验尚未 verified 时只整理计划或待核实草稿。已有稿件与实验记录冲突时指出冲突，不悄悄捏造一致的事实。输出中区分输入原文与建议的新提示词。模型概率只是依赖假设的推演，不是经校准的事实概率。结尾定调可以一句带过，计入视频总时长。系列角标仅用于封面规划，不声称已生成。`;
}

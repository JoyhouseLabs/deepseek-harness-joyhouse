import { randomUUID } from 'node:crypto';
import { fail } from './contracts.ts';
import type { StudioState, Identity, RequestData, Project, Reference } from './contracts.ts';
import { seriesPlan, episodeSnapshot, episodePlan, EPISODE_PLATFORMS, episodePlatform, type ContentSeries, type EpisodePlatform, type SeriesRevision } from './series.ts';
const now=()=>new Date().toISOString();
export function seriesMutation(state:StudioState,identity:Identity,action:string,d:RequestData):{id:string} {
    const all=state.series??=[];
    const own=(id:unknown):ContentSeries=>{const s=all.find(s=>s.id===id);if(!s)fail('NOT_FOUND');if(s.identityId!==identity.id)fail('WRONG_IDENTITY');return s;};
    if(action==='series.save') {
        const old=d.id?own(d.id):undefined, previous=old?.revisions.at(-1);
        if(d.baseRevision!==(previous?.id??null))fail('SERIES_CONFLICT');
        if(old?old.revisions.length>=30:all.filter(s=>s.identityId===identity.id).length>=20)fail('LIMIT');
        const plan=seriesPlan(d.plan),wanted=[...new Set(plan.seasons.flatMap(s=>s.episodes.flatMap(e=>e.referenceIds)))];
        const references=wanted.map(id=>{const current=state.references.find(r=>r.id===id);if(current&&current.identityId!==identity.id)fail('WRONG_IDENTITY');const r=current??old?.revisions.slice().reverse().flatMap(r=>r.references).find(r=>r.id===id);if(!r)fail('NOT_FOUND');return structuredClone(r);});
        const revision:SeriesRevision={...plan,id:randomUUID(),created:now(),references};
        if(JSON.stringify(revision).length>500000)fail('INPUT_LIMIT');
        if(old){old.revisions.push(revision);return {id:old.id};}
        const s:ContentSeries={id:randomUUID(),identityId:identity.id,created:now(),revisions:[revision]};all.push(s);return {id:s.id};
    }
    if(action==='series.variant'||action==='series.sync') {
        const series=own(d.seriesId),revision=series.revisions.at(-1)!;
        if(d.baseSeries!==revision.id)fail('SERIES_CONFLICT');
        if(action==='series.sync') {
            const p=state.projects.find(p=>p.id===d.id);if(!p)fail('NOT_FOUND');if(p.identityId!==identity.id)fail('WRONG_IDENTITY');
            if(p.series?.seriesId!==series.id||!episodePlatform(p))fail('INVALID_SERIES');
            if(d.baseRevision!==(p.revisions.at(-1)?.id??null)||d.basePlan!==(p.plans?.at(-1)?.id??null))fail('CONFLICT');
            if((p.plans?.length??0)>=100)fail('LIMIT');
            const snapshot=episodeSnapshot(revision,p.series.seasonId,p.series.episodeId);
            p.series={...p.series,revisionId:revision.id,snapshot};p.references=structuredClone(snapshot.references);
            p.title=snapshot.episode.title;p.topic={...p.topic,title:snapshot.episode.title,brief:snapshot.episode.question};
            (p.plans??=[]).push({...episodePlan(snapshot,episodePlatform(p)!),id:randomUUID(),created:now()});
            return {id:p.id};
        }
        if(typeof d.platform!=='string'||!EPISODE_PLATFORMS.includes(d.platform as EpisodePlatform)||typeof d.seasonId!=='string'||typeof d.episodeId!=='string')fail('INVALID_INPUT');
        const platform=d.platform as EpisodePlatform,snapshot=episodeSnapshot(revision,d.seasonId,d.episodeId);
        const existing=state.projects.find(p=>p.identityId===identity.id&&p.series?.seriesId===series.id&&p.series.seasonId===d.seasonId&&p.series.episodeId===d.episodeId&&episodePlatform(p)===platform);
        if(existing)return {id:existing.id};
        if(state.projects.filter(p=>p.identityId===identity.id).length>=100)fail('LIMIT');
        const p:Project={id:randomUUID(),identityId:identity.id,title:snapshot.episode.title,format:platform==='xiaohongshu'?'xiaohongshu':'video-script',...(platform==='xiaohongshu'?{}:{videoPlatform:platform}),profile:structuredClone(identity),topic:{id:snapshot.episode.id,identityId:identity.id,title:snapshot.episode.title,brief:snapshot.episode.question,created:now()},references:structuredClone(snapshot.references),revisions:[],plans:[{...episodePlan(snapshot,platform),id:randomUUID(),created:now()}],created:now(),series:{seriesId:series.id,seasonId:d.seasonId,episodeId:d.episodeId,revisionId:revision.id,snapshot}};
        state.projects.push(p);return {id:p.id};
    }
    return fail('UNKNOWN_ACTION');
}

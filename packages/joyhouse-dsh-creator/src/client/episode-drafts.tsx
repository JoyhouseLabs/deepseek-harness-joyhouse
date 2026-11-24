import { useEffect, useRef, useState } from 'react';
import type { ClientApi } from './api.ts';
import type { Mutate } from './panels.tsx';
import { JobCard } from './panels.tsx';
import type { Job, ModelOption, Project, StudioState } from '../contracts.ts';
import type { EpisodePlatform } from '../series.ts';
import { episodePlatform, seriesChanged, type ContentSeries } from '../series.ts';
import { zh, type Key, type Translate } from './locales.ts';
export function EpisodeDrafts({identityId,series,seasonId,episodeId,projects,jobs,models,api,mutate,reload,t,disabled}:{identityId:string;series:ContentSeries;seasonId:string;episodeId:string;projects:Project[];jobs:Job[];models:ModelOption[];api:ClientApi;mutate:Mutate;reload:()=>Promise<void>;t:Translate;disabled:boolean}) {
    const [selection,setSelection]=useState(''),[format,setFormat]=useState<EpisodePlatform>('xiaohongshu-video'),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
    const controller=useRef<AbortController|null>(null),currentJob=useRef<string|null>(null),alive=useRef(true);
    const revision=series.revisions.at(-1)!;
    const mine=projects.filter(p=>p.series?.seriesId===series.id&&p.series.seasonId===seasonId&&p.series.episodeId===episodeId);
    const selected=mine.filter(p=>['wechat-channels',format].includes(episodePlatform(p)!));
    useEffect(()=>{setConsent(false);},[revision.id,format,selection]);
    function stop(){controller.current?.abort();controller.current=null;if(currentJob.current)void api('job.cancel',{identityId,id:currentJob.current}).then(reload).catch(()=>{});currentJob.current=null;}
    useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
    async function generate(){
        const model=models.find(m=>JSON.stringify([m.provider,m.model])===selection);
        if(controller.current||disabled||!model||!consent||selected.some(p=>seriesChanged(p,series)))return;
        const c=new AbortController();controller.current=c;setBusy(true);setConsent(false);setMessage('');
        try {
            for(const platform of ['wechat-channels',format] as EpisodePlatform[]){
                if(c.signal.aborted)break;
                const result=await mutate('series.variant',{identityId,seriesId:series.id,baseSeries:revision.id,seasonId,episodeId,platform});if(!result)break;
                if(c.signal.aborted)break;
                const started=await mutate('job.start',{identityId,projectId:result.id,kind:'draft',provider:model.provider,model:model.model,brief:'根据本期真实实验记录，为当前平台起草独立内容。缺失事实保留待填，不编造结果、提问原文或实验经历。',consent:true});if(!started)break;
                currentJob.current=started.id;
                if(c.signal.aborted){void api('job.cancel',{identityId,id:started.id});break;}
                while(!c.signal.aborted){const state=await api<StudioState>('state',{},c.signal);const job=state.jobs.find(j=>j.id===started.id);if(!job||job.status!=='running')break;await new Promise<void>(resolve=>{const done=()=>{clearTimeout(timer);c.signal.removeEventListener('abort',done);resolve();};const timer=setTimeout(done,500);c.signal.addEventListener('abort',done,{once:true});});}
                currentJob.current=null;await reload();
            }
            if(alive.current&&!c.signal.aborted)setMessage(t('episodeCandidatesReady'));
        }catch(e){if(alive.current&&!c.signal.aborted){const code=e instanceof Error?e.message:'';setMessage(Object.hasOwn(zh,code)?t(code as Key):t('networkError'));}}
        finally{if(controller.current===c)controller.current=null;if(alive.current)setBusy(false);}
    }
    return <details className="generation-drawer"><summary>{t('episodeDrafts')}</summary><p>{t('episodeDraftsHelp')}</p><fieldset disabled={disabled||busy}><label className="field">{t('episodeRedFormat')}<select value={format} onChange={e=>setFormat(e.target.value as EpisodePlatform)}><option value="xiaohongshu-video">{t('xiaohongshu-video')}</option><option value="xiaohongshu">{t('xiaohongshu')}</option></select></label><label className="field">{t('model')}<select value={selection} onChange={e=>setSelection(e.target.value)}><option value="">{t('model')}</option>{models.map(m=><option key={JSON.stringify([m.provider,m.model])} value={JSON.stringify([m.provider,m.model])}>{m.providerName} / {m.name}</option>)}</select></label><label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('episodeDraftConsent')}</label><button disabled={!selection||!consent||selected.some(p=>seriesChanged(p,series))} onClick={()=>void generate()}>{t('episodeGenerateBoth')}</button></fieldset>{busy&&<button onClick={stop}>{t('episodeStopDrafts')}</button>}{selected.some(p=>seriesChanged(p,series))&&<p>{t('seriesNeedsUpdate')}</p>}{message&&<p role="status">{message}</p>}{jobs.filter(j=>j.kind==='draft'&&mine.some(p=>p.id===j.projectId)).slice(-6).reverse().map(job=><section key={job.id}><h4>{t(episodePlatform(mine.find(p=>p.id===job.projectId)!)!)}</h4><JobCard job={job} t={t} busy={disabled||busy} onAdopt={()=>{if(confirm(t('draftConfirm')))void mutate('job.adopt',{identityId,id:job.id});}} onCancel={()=>void mutate('job.cancel',{identityId,id:job.id})}/></section>)}</details>;
}

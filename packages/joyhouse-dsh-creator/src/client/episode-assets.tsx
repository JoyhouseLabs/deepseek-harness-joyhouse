import { useEffect, useRef, useState } from 'react';
import type { ClientApi } from './api.ts';
import type { EpisodeAsset } from '../episode-media.ts';
import type { Project } from '../contracts.ts';
import { isVideoFormat } from '../contracts.ts';
import { contentKey } from '../media-types.ts';
import { zh, type Key, type Translate } from './locales.ts';
export interface EpisodeScope {identityId:string;seriesId:string;seasonId:string;episodeId:string}
export function EpisodeAssets({scope,api,t,disabled,visible=true}:{scope:EpisodeScope;api:ClientApi;t:Translate;disabled:boolean;visible?:boolean}) {
    const [items,setItems]=useState<EpisodeAsset[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[name,setName]=useState(''),[note,setNote]=useState(''),[redacted,setRedacted]=useState(false),[preview,setPreview]=useState<{mime:string;url:string}|null>(null);
    const alive=useRef(true),lock=useRef(false),media=useRef<HTMLMediaElement|null>(null);
    const explain=(e:unknown)=>{const key=e instanceof Error?e.message:'';return Object.hasOwn(zh,key)?t(key as Key):t('MEDIA_FAILED');};
    async function load(){const items=await api<EpisodeAsset[]>('media.episode.list',{...scope});if(alive.current)setItems(items);}
    useEffect(()=>{alive.current=true;void load().catch(e=>setMessage(explain(e)));return()=>{alive.current=false;media.current?.pause();};},[scope.seriesId,scope.seasonId,scope.episodeId]);
    useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
    useEffect(()=>{if(!visible)media.current?.pause();},[visible]);
    async function upload(file:File|undefined,kind:EpisodeAsset['kind']) {
        if(!file||disabled||lock.current)return;if(file.size>32*1024*1024){setMessage(t('MEDIA_LIMIT'));return;}
        lock.current=true;setBusy(true);
        try {const base64=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]!);r.onerror=reject;r.readAsDataURL(file);});
            if(!alive.current)return;await api('media.episode.import',{...scope,name:(name.trim()||file.name).slice(0,100),note,redacted,kind,base64});await load();if(alive.current)setMessage(t('saved'));
        }catch(e){if(alive.current)setMessage(explain(e));}finally{lock.current=false;if(alive.current)setBusy(false);}
    }
    async function show(a:EpisodeAsset){try{const data=await api<{mime:string;base64:string}>('media.episode.preview',{...scope,assetId:a.id});if(alive.current)setPreview({mime:data.mime,url:URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0))],{type:data.mime}))});}catch(e){if(alive.current)setMessage(explain(e));}}
    return <section className="episode-assets"><h3>{t('episodeAssets')}</h3><p className="muted">{t('episodeAssetsHelp')}</p><fieldset disabled={disabled||busy}><label className="field">{t('libraryAssetName')}<input maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label className="field">{t('episodeAssetNote')}<textarea maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="check"><input type="checkbox" checked={redacted} onChange={e=>setRedacted(e.target.checked)}/>{t('episodeRedacted')}</label><div className="actions">{(['image','video','audio'] as const).map(kind=><label key={kind}>{t(kind==='image'?'importImage':kind==='video'?'importVideo':'importVoice')}<input type="file" accept={kind+'/*'} onChange={e=>{void upload(e.target.files?.[0],kind);e.target.value='';}}/></label>)}</div></fieldset>{items.map(a=><div className="library-item" key={a.id}><strong>{a.name}</strong><small>{a.kind} · {t(a.source&&['gateway','local-template','system-tts'].includes(a.source.origin)?'episodeGeneratedAsset':'episodeImportedAsset')} · {t(a.redacted?'episodeRedacted':'episodeUnredacted')} · {a.note}</small><button onClick={()=>void show(a)}>{t('previewMedia')}</button></div>)}{preview&&<div className="media-preview"><button onClick={()=>setPreview(null)}>{t('close')}</button>{preview.mime.startsWith('image/')?<img src={preview.url} alt={t('episodeAssets')}/>:preview.mime.startsWith('video/')?<video ref={el=>{media.current=el;}} controls src={preview.url}/>:<audio ref={el=>{media.current=el;}} controls src={preview.url}/>}</div>}{message&&<p role="status">{message}</p>}</section>;
}
export function EpisodeAssetPicker({project,slot,api,t,act,disabled}:{project:Project;slot:string;api:ClientApi;t:Translate;disabled:boolean;act:(method:string,data:Record<string,unknown>)=>Promise<void>}) {
    const [items,setItems]=useState<EpisodeAsset[]>([]),[error,setError]=useState('');
    if(!project.series)return null;
    const scope={identityId:project.identityId,seriesId:project.series.seriesId,seasonId:project.series.seasonId,episodeId:project.series.episodeId};
    async function load(){try{setItems(await api<EpisodeAsset[]>('media.episode.list',{...scope}));}catch{setError(t('networkError'));}}
    return <details onToggle={e=>{if(e.currentTarget.open)void load();}}><summary>{t('episodeAssets')}</summary><p>{t('episodeReuseHelp')}</p>{items.filter(a=>isVideoFormat(project.format)||a.kind==='image').map(a=><div className="actions" key={a.id}><span>{a.name} · {a.kind}</span><button disabled={disabled} onClick={()=>void act('media.episode.reuse',{...scope,projectId:project.id,key:contentKey(project),assetId:a.id,slot})}>{t('episodeReuse')}</button></div>)}{error&&<p>{error}</p>}</details>;
}

import { useEffect, useState } from 'react';
import type { Project } from '../contracts.ts';
import type { Layout } from '../layout.ts';
import { layoutCurrent } from '../layout.ts';
import { xCount, X_TEMPLATES, type XTemplate, type xPackage } from '../x-posts.ts';
import { contentKey, assetCurrent, type MediaState } from '../media-types.ts';
import { reviewed } from '../workflow.ts';
import type { Mutate } from './panels.tsx';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
import { TextField } from './text-field.tsx';

export function XEditor({project,mutate,dirty,busy,t}:{project:Project;mutate:Mutate;dirty:(v:boolean)=>void;busy:boolean;t:Translate}):React.JSX.Element {
    const latest=project.layouts?.at(-1);
    const initial=():Layout=>latest??{theme:'editorial',xTemplate:'news-v1',pages:[{id:'post-1',title:'1',body:(project.revisions.at(-1)?.content.length??0)<=5000?project.revisions.at(-1)?.content??'':'',imagePrompt:'',sourceIds:[]}]};
    const [value,setValue]=useState(initial),[edited,setEdited]=useState(false),[history,setHistory]=useState('');
    const bases=()=>({baseRevision:project.revisions.at(-1)?.id,basePlan:project.plans?.at(-1)?.id,baseLayout:latest?.id??null});
    const [base,setBase]=useState(bases);
    useEffect(()=>{if(!edited){setValue(initial());setBase(bases());}},[latest?.id,project.revisions.at(-1)?.id,project.plans?.at(-1)?.id,edited]);
    const change=(next:Layout)=>{setValue(next);setEdited(true);dirty(true);};
    const changePage=(i:number,patch:Partial<Layout['pages'][number]>)=>change({...value,pages:value.pages.map((page,n)=>n===i?{...page,...patch}:page)});
    const move=(i:number,delta:number)=>{const pages=[...value.pages];[pages[i],pages[i+delta]]=[pages[i+delta]!,pages[i]!];change({...value,pages});};
    return <section className="card x-editor"><h3>{t('xPostsStage')} · v{project.layouts?.length??0}</h3><p className="muted">{t('xEditorHelp')}</p>
        <fieldset disabled={busy}><label className="field">{t('xTemplate')}<select value={value.xTemplate??'news-v1'} onChange={e=>change({...value,xTemplate:e.target.value as XTemplate})}>{Object.keys(X_TEMPLATES).map(key=><option key={key} value={key}>{t(key as XTemplate)}</option>)}</select><small>{t('xTemplateHelp')}</small></label>
        {value.pages.map((page,i)=>{const count=xCount(page.body);return <section className="card" key={page.id}>
            <div className="source-head"><h4>{t('xPostNumber')} {i+1}</h4><strong role="status" className={count.valid?'':'error'}>{count.weightedLength} / 280 · {t(count.valid?'xCountOK':'xCountInvalid')}</strong></div>
            <TextField label={t('xPostBody')} field="xPost" value={page.body} context={value.pages.filter((_,n)=>Math.abs(n-i)===1).map(p=>p.body).join('\n').slice(0,2000)} disabled={busy} maxLength={5000} onChange={body=>changePage(i,{body})}/>
            {!count.valid && <p className="muted">{t('xShortenHelp')}</p>}
            <details><summary>{t('xOptionalImage')}</summary><TextField label={t('imagePrompt')} field="imagePrompt" value={page.imagePrompt} maxLength={3000} disabled={busy} onChange={imagePrompt=>changePage(i,{imagePrompt})}/></details>
            {!!project.references.length && <details><summary>{t('sourceIds')}</summary><label className="field">{t('xSourcesHelp')}<select multiple value={page.sourceIds} onChange={e=>changePage(i,{sourceIds:Array.from(e.target.selectedOptions,o=>o.value)})}>{project.references.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label></details>}
            <div className="actions"><button aria-label={`${t('xUp')} ${i+1}`} disabled={!i} onClick={()=>move(i,-1)}>↑</button><button aria-label={`${t('xDown')} ${i+1}`} disabled={i===value.pages.length-1} onClick={()=>move(i,1)}>↓</button><button disabled={value.pages.length===1} onClick={()=>change({...value,pages:value.pages.filter((_,n)=>n!==i)})}>{t('remove')}</button>{project.format==='x-thread' && <button disabled={value.pages.length>=20} onClick={()=>{const pages=[...value.pages];pages.splice(i+1,0,{id:`post-${crypto.randomUUID()}`,title:String(i+2),body:'',imagePrompt:'',sourceIds:[]});change({...value,pages});}}>{t('xInsert')}</button>}</div>
        </section>;})}
        <button className="primary" disabled={(!edited&&layoutCurrent(project))||!project.revisions.length||!project.plans?.at(-1)?.outline||value.pages.some(p=>!p.body.trim())} onClick={()=>void mutate('project.layout',{identityId:project.identityId,id:project.id,...base,layout:value}).then(result=>{if(result){setEdited(false);dirty(false);}})}>{t('xSave')}</button></fieldset>
        {!!project.layouts?.length && <details><summary>{t('history')}</summary><select aria-label={t('history')} value={history} onChange={e=>setHistory(e.target.value)}><option value="">{t('history')}</option>{[...project.layouts].reverse().map((l,i)=><option key={l.id} value={l.id}>v{project.layouts!.length-i} · {new Date(l.created).toLocaleString()}</option>)}</select><button disabled={busy||!history} onClick={()=>{const l=project.layouts?.find(l=>l.id===history);if(l&&(!edited||confirm(t('unsaved'))))change(l);}}>{t('restore')}</button></details>}
    </section>;
}

type ExportPackage=Omit<ReturnType<typeof xPackage>,'posts'>&{posts:(ReturnType<typeof xPackage>['posts'][number]&{image:{assetId:string;filename:string;mime:string}|null})[]};
function download(value:BlobPart,name:string,type='text/plain;charset=utf-8') {const url=URL.createObjectURL(new Blob([value],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function XExport({project,api,disabled,t,visible}:{project:Project;api:ClientApi;disabled:boolean;t:Translate;visible:boolean}):React.JSX.Element {
    const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
    const [media,setMedia]=useState<MediaState|null>(null);
    const scope={projectId:project.id,identityId:project.identityId,key:contentKey(project)};
    useEffect(()=>setMessage(''),[scope.key]);
    useEffect(()=>{if(!visible)return;let cancelled=false;const refresh=()=>void api<MediaState>('media.state',scope).then(value=>{if(!cancelled)setMedia(value);}).catch(()=>{if(!cancelled)setMedia(null);});refresh();const timer=setInterval(refresh,3000);return()=>{cancelled=true;clearInterval(timer);};},[scope.key,visible]);
    async function run(kind:'copy'|'txt'|'json'|'image',id?:string) {
        if(busy)return;setBusy(true);setMessage('');
        try {
            const result=await api<ExportPackage>('media.x.export',scope);
            const post=id?result.posts.find(p=>p.id===id):undefined;
            if(id&&!post)throw new Error('MEDIA_STALE');
            if(kind==='copy'){await navigator.clipboard.writeText(post!.text);setMessage(t('xCopied'));}
            if(kind==='txt')download(result.posts.map(p=>p.text).join('\n\n---\n\n'),'x-posts.txt');
            if(kind==='json')download(JSON.stringify(result,null,2),'x-posts.json','application/json;charset=utf-8');
            if(kind==='image'){
                if(!post?.image)throw new Error('X_NO_IMAGE');
                const file=await api<{base64:string;mime:string}>('media.export',{...scope,assetId:post.image.assetId});
                download(Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0)),post.image.filename,file.mime);
            }
            if(kind!=='copy')setMessage(t('downloaded'));
        }catch(error){const code=error instanceof Error?error.message:'';setMessage(Object.hasOwn(zh,code)?t(code as Key):t(kind==='copy'?'xCopyFailed':'networkError'));}
        finally{setBusy(false);}
    }
    return <section className="card x-export"><h3>{t('xPreviewExport')}</h3><p className="muted">{t('xExportHelp')}</p><fieldset disabled={disabled||busy||!reviewed(project)}><div className="actions"><button onClick={()=>void run('txt')}>{t('xExportText')}</button><button onClick={()=>void run('json')}>{t('xExportPackage')}</button></div>
        {project.layouts?.at(-1)?.pages.map((p,i)=>{const image=media?.assets.find(a=>a.id===media.bindings[p.id]?.visual);const current=!!image && assetCurrent(project,image);return <section className="card" key={p.id}><h4>{t('xPostNumber')} {i+1} · {xCount(p.body).weightedLength}/280</h4><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.body}</p>{current&&image&&<img alt={`${t('xOptionalImage')} ${i+1}`} src={'/api/joyhouse-creator/media?'+new URLSearchParams({...scope,assetId:image.id}).toString()} style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/>}{!current&&<p className="muted">{t(image?'MEDIA_STALE':'xNoImageSelected')}</p>}<div className="actions"><button onClick={()=>void run('copy',p.id)}>{t('xCopyPost')}</button><button disabled={!current} onClick={()=>void run('image',p.id)}>{t('xDownloadImage')}</button></div></section>;})}</fieldset>{message&&<p role="status">{message}</p>}</section>;
}

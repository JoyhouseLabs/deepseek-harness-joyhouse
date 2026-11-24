import { EpisodeAssetPicker } from './episode-assets.tsx';
import { renderReadiness } from '../render-readiness.ts';
import { assetCurrent } from '../media-types.ts';
import { isVideoFormat, isXFormat } from '../contracts.ts';
import type { MediaPrice } from '../media-pricing.ts';
import type { CatalogView } from '../catalog.ts';
import type { CloudAuthorization } from '../cloud-authorization.ts';
import { MediaLibrary } from './media-library.tsx';
import {VoiceStudio} from './voice-studio.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Project } from '../contracts.ts';
import type { MediaState, MediaAsset, MediaSlot } from '../media-types.ts';
import { contentKey, mediaSlots } from '../media-types.ts';
import { reviewed } from '../workflow.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
type ConnectionConfig = {
    revision?:string;
    authorization?: 'account';
    mode?: 'custom' | 'cloud';
    protocol?: 'aiai-v1' | 'openai-media-v1';
    baseUrl: string;
    imageModel: string;
    videoModel: string;
    configured: boolean;
    tts?: boolean;
};
const accountWalletUrl = 'https://app.joyhouse.chat/account';
export type Config = ConnectionConfig & { custom?: ConnectionConfig; cloud?: ConnectionConfig };
export function ProductionPanel({ project, api, disabled, visible, voiceDirty, onVoiceDirty, t, storyboard, step = 2 }: {
    step?: number;
    storyboard?: ((renderMedia: (id: string, placement?: 'prompt' | 'assets') => React.ReactNode) => React.ReactNode) | undefined;
    project: Project;
    api: ClientApi;
    disabled: boolean;
    visible:boolean;voiceDirty:boolean;onVoiceDirty:(value:boolean)=>void;
    t: Translate;
}): React.JSX.Element {
    const [state, setState] = useState<MediaState | null>(null), [config, setConfig] = useState<Config | null>(null), [tools, setTools] = useState<{
        ffmpeg: boolean;
        tts: boolean;
    } | null>(null), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [preview, setPreview] = useState<{
        url: string;
        slot: string;
        mime: string;
    } | null>(null), [html, setHtml] = useState('');
    const [prices,setPrices]=useState<MediaPrice[]>([]),[catalog,setCatalog]=useState<CatalogView|null>(null);
    useEffect(()=>{let cancelled=false;setPrices([]);setCatalog(null);if(!config?.configured || !visible)return;const refreshPrices=()=>{void api<{prices?:MediaPrice[];catalog?:CatalogView}>('media.catalog').then(r=>{if(!cancelled){setPrices(r.prices??[]);setCatalog(r.catalog??null);}}).catch(()=>{if(!cancelled){setPrices([]);setCatalog(null);}});};refreshPrices();const timer=setInterval(refreshPrices,60000);return()=>{cancelled=true;clearInterval(timer);};},[config?.revision,config?.mode,config?.baseUrl,config?.imageModel,config?.videoModel,config?.configured,visible]);
    const [voiceSlot, setVoiceSlot] = useState(''), [feedbackSlot, setFeedbackSlot] = useState('');
    const [needsTopup, setNeedsTopup] = useState(false);
    const alive = useRef(true), lock = useRef(false);
    const scope = { projectId: project.id, identityId: project.identityId, key: contentKey(project) }, slots = mediaSlots(project).map((slot,i)=>isXFormat(project.format)?{...slot,title:`${t('xPostNumber')} ${i+1}`}:slot);
    const explain = (e: unknown) => { const code = e instanceof Error ? e.message : ''; return Object.hasOwn(zh, code) ? t(code as Key) : t('MEDIA_FAILED'); };
    async function refresh() { const result = await api<MediaState>('media.state', scope); if (alive.current)
        setState(result); }
    async function act(method: string, data: Record<string, unknown> = {}) { if (lock.current)
        return; lock.current = true; setBusy(true); setFeedbackSlot(typeof data.slot === 'string' ? data.slot : ''); setMessage(''); setNeedsTopup(false); try {
        await api(method, { ...scope, ...data, version: state?.version });
        await refresh();
        if (alive.current)
            setMessage(t(method === 'media.start' ? 'generating' : 'saved'));
    }
    catch (e) {
        if (alive.current) {
            const topup = config?.authorization === 'account' && e instanceof Error && e.message === 'CLOUD_QUOTA_EXHAUSTED';
            setNeedsTopup(topup);
            setMessage(topup ? t('accountMediaExhausted') : explain(e));
        }
    }
    finally {
        lock.current = false;
        if (alive.current)
            setBusy(false);
    } }
    useEffect(() => { alive.current = true; void refresh().catch(e => setMessage(explain(e))); void api<Config>('media.config').then(setConfig).catch(e => setMessage(explain(e))); void api<{
        ffmpeg: boolean;
        tts: boolean;
    }>('media.tools').then(setTools).catch(() => { }); const timer = setInterval(() => { if (!lock.current)
        void refresh().catch(() => { }); }, 3000); return () => { alive.current = false; clearInterval(timer); }; }, [project.id]);
    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        const reload = () => { void api<Config>('media.config').then(value => { if (!cancelled) setConfig(value); }).catch(() => {}); };
        reload(); const timer = setInterval(reload, 5000);
        return () => { cancelled = true; clearInterval(timer); };
    }, [project.id, visible]);
    useEffect(() => () => { if (preview)
        URL.revokeObjectURL(preview.url); }, [preview]);
    async function show(a: MediaAsset, download = false, format = '') { try {
        if(a.kind==='render' && format!=='srt') {
            const url='/api/joyhouse-creator/media?'+new URLSearchParams({...scope,assetId:a.id,...(download?{download:'1'}:{})}).toString();
            if(download){const link=document.createElement('a');link.href=url;link.download=`${a.id}.mp4`;link.click();}
            else setPreview({url,mime:a.mime,slot:a.slot});return;
        }
        const data = await api<{
            mime: string;
            base64: string;
        }>(download ? 'media.export' : 'media.asset', { ...scope, assetId: a.id, format });
        const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0)), url = URL.createObjectURL(new Blob([bytes], { type: data.mime }));
        if (download) {
            const link = document.createElement('a');
            link.href = url;
            link.download = `${a.slot}-${a.id.slice(0, 8)}.${format==='srt'?'srt':a.kind === 'image' ? 'png' : a.kind === 'audio' ? 'audio' : 'mp4'}`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        else
            setPreview({ url, mime: data.mime, slot: a.slot });
    }
    catch (e) {
        setMessage(explain(e));
    } }
    async function importFile(file: File | undefined, slot: string, kind: string) { if (!file)
        return; if (file.size > 32 * 1024 * 1024) {
        setMessage(t('MEDIA_LIMIT'));
        return;
    } try {
        const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]!); reader.onerror = reject; reader.readAsDataURL(file); });
        await act('media.import', { base64, kind, slot });
    }
    catch (e) {
        setMessage(explain(e));
    } }
    const blocked = disabled || busy || voiceDirty || !state, active = state?.jobs.some(j => j.status === 'running') ?? false;
    const readiness = state && isVideoFormat(project.format) ? renderReadiness(project,state) : null;
    const adoptedVisuals = slots.filter(slot => state?.assets.some(a => a.id === state.bindings[slot.id]?.visual && assetCurrent(project,a))).length;
    const adoptedVoices = slots.filter(slot => state?.assets.some(a => a.id === state.bindings[slot.id]?.voice && assetCurrent(project,a))).length;
    const mediaPreview = preview && <div className="media-preview"><button onClick={() => setPreview(null)}>{t('close')}</button>{preview.mime.startsWith('image/') ? <img src={preview.url} alt={t('previewMedia')}/> : preview.mime.startsWith('video/') ? <video controls src={preview.url}/> : <audio controls src={preview.url}/>}</div>;
    const renders = state?.assets.filter(a => a.kind === 'render' && !a.chapterId).slice().reverse() ?? [];
    const chapterRenders=(project.storyboards?.at(-1)?.chapters??[]).map(c=>state?.assets.findLast(a=>a.kind==='render' && a.chapterId===c.id)).filter((a):a is MediaAsset=>!!a);
    function renderCandidate(a: MediaAsset, latest: boolean): React.JSX.Element {
        const stale = !assetCurrent(project,a) || !state?.currentRecipe || a.recipe !== (a.chapterId?state.chapterRecipes?.[a.chapterId]:state.currentRecipe);
        const reason = stale ? 'renderOutdated' : !reviewed(project) ? 'renderNeedsReview' : 'renderReady';
        return <section className="render-candidate" data-latest={latest} key={a.id}><strong>{a.chapterId ? project.storyboards?.at(-1)?.chapters?.find(c=>c.id===a.chapterId)?.title ?? t('chapterPreview') : t(latest ? 'latestRender' : 'renderCandidate')} · {Math.round(a.duration)} s</strong><small>{new Date(a.created).toLocaleString()} · {a.id.slice(0,8)}</small><p className="muted">{t(reason)}</p><div className="actions"><button onClick={() => void show(a)}>{t('previewMedia')}</button><button disabled={blocked || stale || !reviewed(project)} onClick={() => void show(a, true)}>{t('exportVideo')}</button><button disabled={blocked || stale || !reviewed(project)} onClick={() => void show(a, true, 'srt')}>{t('actualSubtitles')}</button>{project.format==='youtube-video' && !a.chapterId && <><button disabled={blocked || stale || !reviewed(project)} onClick={()=>void api('media.publication',{...scope,assetId:a.id}).then(data=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='youtube-publication.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}).catch(e=>setMessage(explain(e)))}>{t('exportPublication')}</button><button disabled={blocked || stale || !reviewed(project)} onClick={()=>void api<{base64:string}>('media.thumbnail',scope).then(data=>{const link=document.createElement('a');link.href='data:image/png;base64,'+data.base64;link.download='youtube-thumbnail.png';link.click();}).catch(e=>setMessage(explain(e)))}>{t('exportThumbnail')}</button></>}</div></section>;
    }
    const topupLink = <a href={accountWalletUrl} target="_blank" rel="noreferrer">{t('accountMediaTopup')}</a>;
    const recentGeneration = state?.jobs.findLast(j => j.slot === feedbackSlot && (j.kind === 'image' || j.kind === 'video'));
    const accountBalanceRejected = recentGeneration?.error === 'accountMediaExhausted';
    const showTopup = config?.authorization === 'account' && (needsTopup || accountBalanceRejected);
    const generationFeedback = message && <p role="status">
        {showTopup ? <>{t('accountMediaExhausted')} {topupLink}</> : message}
    </p>;
    function renderMedia(id: string, placement: 'prompt' | 'assets' = 'assets'): React.ReactNode {
        const slot = slots.find(s => s.id === id);
        if (!slot) return <p className="notice">{t('saveShotForMedia')}</p>;
        if (placement === 'prompt') return <div className="prompt-generation">{feedbackSlot === id && generationFeedback}{disabled && <p>{t('saveShotForMedia')}</p>}<fieldset disabled={blocked}><Slot api={api} controlsOnly inline key={`${slot.id}-${contentKey(project)}`} slot={slot} project={project} state={state} config={config} prices={prices} catalog={catalog} t={t} active={active} act={act} show={show} upload={importFile}/></fieldset>{!config?.configured && <p className="muted">{t('configureShotImages')} <button onClick={() => { const settings = document.getElementById('creator-media-provider') as HTMLDetailsElement | null; if (settings) { settings.open = true; settings.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }}>{t('configureImageProvider')}</button></p>}</div>;
        return <div className="shot-production"><h4>{t('shotMedia')}</h4>{disabled && <p className="notice">{t('saveShotForMedia')}</p>}<fieldset disabled={blocked}><Slot api={api} assetsOnly key={`${slot.id}-${contentKey(project)}`} inline slot={slot} project={project} state={state} config={config} prices={prices} catalog={catalog} t={t} active={active} act={act} show={show} upload={importFile}/></fieldset>{preview?.slot === id && mediaPreview}<button disabled={blocked} aria-expanded={voiceSlot === id} onClick={() => { if (!voiceDirty) setVoiceSlot(voiceSlot === id ? '' : id); }}>{t('ownVoice')}</button>{voiceSlot === id && <VoiceStudio key={id} fixedSlot={id} project={project} state={state} api={api} t={t} visible={visible && step === 2} disabled={disabled || busy || !state} refresh={refresh} onDirty={onVoiceDirty}/>}</div>;
    }
    return <><div hidden={step !== 1 && step !== 2}>{storyboard?.(renderMedia)}</div><section className="card production" hidden={step !== 2 && (step !== 3 || isXFormat(project.format))}><h3>{t(isXFormat(project.format)?'xImages':step === 3 ? 'finishVideo' : 'productionSettings')}</h3><p>{t('visualProgress')} {adoptedVisuals}/{slots.length}{isVideoFormat(project.format) && <> · {t('voiceProgress')} {adoptedVoices}/{slots.length}</>}</p>{step === 3 && readiness && <div className="notice render-readiness" role="status"><p>{t('renderDuration')} {Math.ceil(readiness.seconds)} s / {readiness.limit} s</p>{readiness.reason && <p>{t(readiness.reason)}</p>}{!!readiness.emptyChapters.length && <p>{readiness.emptyChapters.map(c=>c.title).join(' · ')}</p>}{readiness.missingVisuals>0 && <p>{t('missingVisualGuidance')} ({readiness.missingVisuals})</p>}</div>}{(!feedbackSlot || !isVideoFormat(project.format)) && generationFeedback}{config && <div hidden={step !== 2}><ProviderSettings api={api} config={config} t={t} changed={() => void api<Config>('media.config').then(setConfig)}/></div>}<p hidden={isXFormat(project.format)}>{tools?.ffmpeg ? t('ffmpegReady') : t('ffmpegMissing')} · {tools?.tts ? t('ttsReady') : t('ttsImport')}</p>{project.format==='youtube-video' && <section><h4>{t('chapterProduction')}</h4><p className="muted">{t('chapterProductionHelp')}</p>{project.storyboards?.at(-1)?.chapters?.map(c=><div className="actions" key={c.id}><strong>{c.title}</strong><button disabled={blocked || active || !project.storyboards!.at(-1)!.shots.some(s=>s.chapterId===c.id)} onClick={()=>void act('media.start',{kind:'cards',chapterId:c.id,operationId:crypto.randomUUID()})}>{t('chapterCards')}</button><button disabled={blocked || active || !tools?.ffmpeg || !state || !renderReadiness(project,state,c.id).ready} onClick={()=>void act('media.start',{kind:'render',chapterId:c.id,operationId:crypto.randomUUID()})}>{t('renderChapter')}</button></div>)}</section>}{!slots.length ? <p>{t('mediaNeedLayout')}</p> : <><fieldset disabled={blocked}><div className="actions"><button hidden={step !== 2} disabled={active} onClick={() => void act('media.start', { kind: 'cards', operationId: crypto.randomUUID() })}>{t('makeCards')}</button>{!isVideoFormat(project.format) && !isXFormat(project.format) && <button onClick={() => void api<{
        html: string;
    }>('media.html', scope).then(r => setHtml(r.html)).catch(e => setMessage(explain(e)))}>{t('previewArticle')}</button>}{!isVideoFormat(project.format) && !isXFormat(project.format) && <button disabled={!reviewed(project)} onClick={() => void api<{
        html: string;
    }>('media.html', { ...scope, export: true }).then(r => { const url = URL.createObjectURL(new Blob([r.html], { type: 'text/html;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'article.html'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }).catch(e => setMessage(explain(e)))}>{t('exportArticle')}</button>}</div>{html && <iframe title={t('previewArticle')} sandbox="" srcDoc={html} style={{ width: '100%', height: 500, border: 0 }}/>}{!isVideoFormat(project.format) && <div hidden={step !== 2}>{slots.map(slot => <Slot api={api} key={`${slot.id}-${contentKey(project)}`} slot={slot} project={project} state={state} config={config} prices={prices} catalog={catalog} t={t} active={active} act={act} show={show} upload={importFile}/>)}</div>}{isVideoFormat(project.format) && <section hidden={step !== 3}><MediaLibrary project={project} state={state} api={api} t={t} disabled={blocked} visible={visible && step === 3} refresh={refresh} onBusy={value => { lock.current = value; setBusy(value); }}/>
<button className="primary" disabled={active || !tools?.ffmpeg || !readiness?.ready} onClick={() => void act('media.start', { kind: 'render', operationId: crypto.randomUUID() })}>{t('renderVideo')}</button><p className="muted">{t('renderHelp')}</p></section>}</fieldset></>}{state?.jobs.filter(j=>j.status==='running' && j.kind==='render').map(j=><p key={j.id} role="status">{t('renderProgress')} · {j.progress?.completed??0}/{j.progress?.total??slots.length} {t('shots')} · {t('cachedSegments')} {j.progress?.cached??0}</p>)}{!!state?.jobs.length && <details><summary>{t('mediaJobs')}</summary>{[...state.jobs].reverse().slice(0, 20).map(j => <div key={j.id} className="media-job"><strong>{j.kind} · {t(j.status === 'unknown' ? 'submissionUnknown' : j.status === 'waiting' ? 'waiting' : j.status)}</strong><small>{new Date(j.created).toLocaleString()} · {j.taskId ?? j.id.slice(0, 8)}</small>{j.progress && <p role="status">{t('shots')} {j.progress.completed}/{j.progress.total} · {t('cachedSegments')} {j.progress.cached}</p>}{j.error && <p>{Object.hasOwn(zh, j.error) ? t(j.error as Key) : j.error}{j.error === 'accountMediaExhausted' && <> {topupLink}</>}</p>}{j.status === 'waiting' && j.taskId && <button disabled={busy || active} onClick={() => void act('media.resume', { id: j.id })}>{t('resumeMedia')}</button>}{(j.status === 'unknown' || j.status === 'waiting') && !active && <button onClick={() => { const taskId = prompt(t('reconcileHelp')); if (taskId !== null && confirm(t('reconcileConfirm')))
        void act('media.reconcile', { id: j.id, taskId, checked: true }); }}>{t('reconcileTask')}</button>}{j.kind==='render' && ['failed','cancelled'].includes(j.status) && <button disabled={active || blocked || j.key!==contentKey(project)} onClick={()=>void act('media.start',{kind:'render',...(j.chapterId?{chapterId:j.chapterId}:{}),operationId:crypto.randomUUID()})}>{t('retryRender')}</button>}{j.status === 'running' && <button onClick={() => void act('media.cancel', { id: j.id })}>{t('cancelJob')}</button>}{j.prompt && <details><summary>{t('imagePrompt')}</summary><p>{j.prompt}</p></details>}</div>)}</details>}<div hidden={step !== 3 && project.format!=='youtube-video'}>{renders[0] && renderCandidate(renders[0], true)}{chapterRenders.map(a=>renderCandidate(a,false))}{renders.length > 1 && <details className="render-history"><summary>{t('renderHistory')} · {renders.length - 1}</summary>{renders.slice(1).map(a => renderCandidate(a, false))}</details>}</div>{(!isVideoFormat(project.format) || !slots.some(s => s.id === preview?.slot)) && mediaPreview}</section></>;
}
function Slot({ api, slot, project, state, config, prices=[], catalog=null, t, active, act, show, upload, inline = false, controlsOnly = false, assetsOnly = false }: {
    api: ClientApi;
    inline?: boolean; controlsOnly?: boolean; assetsOnly?: boolean; prices?:MediaPrice[]; catalog?:CatalogView|null;
    slot: MediaSlot; project: Project; state: MediaState | null; config: Config | null; t: Translate; active: boolean;
    act: (method: string, data?: Record<string, unknown>) => Promise<void>;
    show: (a: MediaAsset, download?: boolean) => Promise<void>;
    upload: (f: File | undefined, slot: string, kind: string) => Promise<void>;
}): React.JSX.Element {
    const [prompt, setPrompt] = useState(slot.prompt), [consent, setConsent] = useState(false), [seconds,setSeconds] = useState(slot.duration);
    const videoModel = catalog?.models.find(m=>m.kind==='video' && m.id===config?.videoModel);
    const minSeconds=videoModel?.outputs.seconds?.min??1,maxSeconds=videoModel?.outputs.seconds?.max??60;
    // Mirrors the Host rule: the model must declare a first frame and accept inline image data.
    const firstFrameCapable = videoModel?.inputs.firstFrame===true && (videoModel.inputs.image==='base64' || videoModel.inputs.image==='both');
    const adoptedImage = state?.assets.find(a => a.id === state.bindings[slot.id]?.visual && a.kind === 'image' && assetCurrent(project,a));
    const validDuration=Number.isInteger(seconds) && seconds>=minSeconds && seconds<=maxSeconds;
    const video = isVideoFormat(project.format);
    const ratio=project.storyboards?.at(-1)?.aspectRatio??'1:1';
    const priceFor=(kind:'image'|'video')=>prices.find(p=>p.kind===kind && p.id===(kind==='image'?config?.imageModel:config?.videoModel))?.rates[ratio];
    const imagePrice=priceFor('image'),videoPrice=priceFor('video');
    useEffect(()=>{setConsent(false);},[config?.revision,config?.mode,config?.baseUrl,config?.imageModel,config?.videoModel,imagePrice,videoPrice,adoptedImage?.id]);
    const controls = <>{!inline && <label className="field">{t('imagePrompt')}<textarea maxLength={3000} value={prompt} onChange={e => setPrompt(e.target.value)}/></label>}{video && <label className="field">{t('generationSeconds')}<input type="number" min={minSeconds} max={maxSeconds} step={1} value={seconds} onChange={e=>{setSeconds(Number(e.target.value));setConsent(false);}}/ ><small>{t('shotSeconds')} {slot.duration} s · {t('supportedSeconds')} {minSeconds}–{maxSeconds} s</small>{seconds!==slot.duration && <small>{t(seconds<slot.duration?'videoFreezeHelp':'videoTrimHelp')}</small>}{!validDuration && <small role="alert">{t('MEDIA_DURATION_UNSUPPORTED')}</small>}</label>}<p className="muted">{project.storyboards?.at(-1)?.aspectRatio??'1:1'} · {t('generationUsage')} 1 {t('imageUnit')}{video && <> / {seconds} s</>} · {t('priceAtGateway')}{(imagePrice!==undefined || videoPrice!==undefined) && <><br/>{t('referencePrice')} {imagePrice!==undefined && <>{t('imageUnit')} ¥{imagePrice.toFixed(3)}</>}{videoPrice!==undefined && video && validDuration && <> · {seconds}s ¥{(videoPrice*seconds).toFixed(3)}</>}</>}{config?.mode==='cloud' && <> <a href="https://gateway.joyhouse.chat/pricing" target="_blank" rel="noreferrer">{t('viewPricing')}</a></>}</p><div className="actions"><button className="primary" disabled={active || !config?.configured || !consent || !prompt.trim()} onClick={() => void act('media.start', { kind: 'image', slot: slot.id, prompt, consent, operationId: crypto.randomUUID() })}>{t('generateImage')}</button>{video && <button disabled={active || !config?.configured || !consent || !prompt.trim() || !validDuration} onClick={() => void act('media.start', { kind: 'video', slot: slot.id, prompt, consent, durationSeconds:seconds, operationId: crypto.randomUUID() })}>{t('generateVideo')} · {seconds} s</button>}{video && firstFrameCapable && adoptedImage && <button disabled={active || !config?.configured || !consent || !prompt.trim() || !validDuration} onClick={() => void act('media.start', { kind: 'video', slot: slot.id, prompt, consent, durationSeconds:seconds, firstFrameAssetId: adoptedImage.id, operationId: crypto.randomUUID() })}>{t('generateVideoFromImage')} · {seconds} s</button>}</div>{video && firstFrameCapable && adoptedImage && <small>{t('videoFromImageHelp')}</small>}<label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>{t('mediaConsent')}</label></>;
    if (controlsOnly) return <div className="shot-generation-controls">{controls}</div>;
    return <details open={inline || undefined} className="media-slot"><summary>{slot.title} · {state?.assets.some(a => a.id === state.bindings[slot.id]?.visual && assetCurrent(project,a)) ? t('visualSelected') : t(isXFormat(project.format)?'xNoImageSelected':'visualMissing')}</summary>{!assetsOnly && controls}{project.series&&<EpisodeAssetPicker project={project} slot={slot.id} api={api} t={t} act={act} disabled={active}/>} {isXFormat(project.format) && <><XImageReuse api={api} project={project} slot={slot.id} t={t} act={act}/><button disabled={!state?.bindings[slot.id]?.visual} onClick={()=>void act('media.unbind',{slot:slot.id,role:'visual'})}>{t('xNoImage')}</button></>}<div className="actions">{video && <button disabled={active || !config?.tts} onClick={() => void act('media.start', { kind: 'voice', slot: slot.id, operationId: crypto.randomUUID() })}>{t('makeVoice')}</button>}{(['image', ...(video ? ['video', 'audio'] : [])] as const).map(kind => <label key={kind}>{t(kind === 'image' ? 'importImage' : kind === 'video' ? 'importVideo' : 'importVoice')}<input type="file" accept={`${kind}/*`} onChange={e => { void upload(e.target.files?.[0], slot.id, kind); e.target.value = ''; }}/></label>)}</div>{state?.assets.filter(a => a.slot === slot.id && (!inline || a.kind !== 'audio')).slice(-12).reverse().map(a => <div className="actions" key={a.id}><small>{a.origin} · {a.kind} · {new Date(a.created).toLocaleTimeString()}</small><button onClick={() => void show(a)}>{t('previewMedia')}</button><button disabled={!assetCurrent(project,a)} aria-pressed={state.bindings[slot.id]?.[a.kind === 'audio' ? 'voice' : 'visual'] === a.id} onClick={() => void act('media.bind', { assetId: a.id, slot: slot.id, role: a.kind === 'audio' ? 'voice' : 'visual' })}>{t('adoptMedia')}</button>{project.series&&a.kind!=='render'&&<button disabled={!assetCurrent(project,a)} onClick={()=>void act('media.episode.save',{identityId:project.identityId,seriesId:project.series!.seriesId,seasonId:project.series!.seasonId,episodeId:project.series!.episodeId,assetId:a.id,name:(slot.title+' · '+a.kind).slice(0,100),note:'',redacted:false})}>{t('episodeSaveAsset')}</button>}{a.kind === 'image' && <button disabled={!reviewed(project) || !assetCurrent(project,a)} onClick={() => void show(a, true)}>{t('exportImage')}</button>}</div>)}</details>;
}
interface ProviderSettingsProps {
    api: ClientApi; config: Config; t: Translate; changed: () => void; expanded?:boolean;
}

export function ProviderSettings(props: ProviderSettingsProps): React.JSX.Element {
    if (props.config.authorization === 'account') return <AccountMediaSettings {...props}/>;
    return <ManualProviderSettings {...props}/>;
}

function AccountMediaSettings({ api, config, t, changed, expanded }: ProviderSettingsProps): React.JSX.Element {
    const [balance, setBalance] = useState<CloudAuthorization | { state: 'disconnected' } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    async function check() {
        setBusy(true);
        setError(false);
        try { setBalance(await api<CloudAuthorization | { state: 'disconnected' }>('media.cloud.status')); changed(); }
        catch { setError(true); }
        finally { setBusy(false); }
    }
    useEffect(() => { setBalance(null); }, [config.revision]);
    const state = balance?.state ?? (config.configured ? 'ready' : 'disconnected');
    return <details open={expanded || undefined}>
        <summary>{t('mediaGateway')} · {t('accountMediaGateway')}</summary>
        <p>{t(state === 'ready' ? 'cloudReady' : state === 'exhausted' ? 'accountMediaExhausted' : 'accountMediaPending')}</p>
        {config.configured && <p className="gateway-model-ids">{t('imageModel')} {config.imageModel} · {t('videoModel')} {config.videoModel}</p>}
        {balance && 'used' in balance && balance.accountAvailable !== null && <p role="status">{t('cloudAccountQuota')} {balance.accountAvailable}</p>}
        <div className="actions">
            <a href={accountWalletUrl} target="_blank" rel="noreferrer">{t(state === 'exhausted' ? 'accountMediaTopup' : 'accountMediaManage')}</a>
            <button type="button" disabled={busy} onClick={() => void check()}>{t('checkCloudAuthorization')}</button>
        </div>
        {error && <p role="alert">{t('CLOUD_UNREACHABLE')}</p>}
        {config.custom && <details><summary>{t('accountMediaAdvanced')}</summary>
            <ManualProviderSettings api={api} config={{ ...config.custom, custom: config.custom, ...(config.cloud ? { cloud: config.cloud } : {}) }} t={t} changed={changed} expanded/>
        </details>}
    </details>;
}

function ManualProviderSettings({ api, config, t, changed, expanded=false }: ProviderSettingsProps): React.JSX.Element {
    const [value, setValue] = useState<ConnectionConfig>(config), [key, setKey] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
    const mode = value.mode ?? 'custom';
    const [models,setModels]=useState<string[]>([]),[catalog,setCatalog]=useState<CatalogView|null>(null),[authorization,setAuthorization]=useState<CloudAuthorization|{state:'disconnected'}|null>(null),[cloudToken,setCloudToken]=useState('');
    useEffect(()=>{let cancelled=false;setModels([]);setCatalog(null);if(config.configured)void api<{models:string[];catalog?:CatalogView}>('media.catalog').then(r=>{if(!cancelled){setModels(r.models);setCatalog(r.catalog??null);}}).catch(()=>{});return()=>{cancelled=true;};},[config.revision,config.mode,config.baseUrl,config.configured]);
    async function cloudAction(action:'status'|'connect'|'disconnect') {
        setBusy(true);setMessage('');
        try {const result=await api<CloudAuthorization|{state:'disconnected'}>(`media.cloud.${action}`,action==='connect'?{token:cloudToken}:{});setAuthorization(action==='disconnect'?{state:'disconnected'}:result);setCloudToken('');delete drafts.current.cloud;setDirty(false);changed();}
        catch(e){const code=e instanceof Error?e.message:'';setMessage(Object.hasOwn(zh,code)?t(code as Key):t('CLOUD_UNREACHABLE'));}
        finally{setBusy(false);}
    }
    const drafts = useRef<Partial<Record<'custom' | 'cloud', {value:ConnectionConfig;key:string}>>>({});
    useEffect(() => { if (!dirty) setValue(config); }, [config, dirty]);
    const edit = (patch: Partial<ConnectionConfig>) => { setValue(v => ({ ...v, ...patch })); setDirty(true); setMessage(''); };
    function choose(mode: 'custom' | 'cloud') {
        drafts.current[value.mode ?? 'custom'] = {value,key};
        const draft = drafts.current[mode];
        const pick=(kind:'image'|'video')=>(catalog?.models.find(m=>m.kind===kind&&m.available)??catalog?.models.find(m=>m.kind===kind))?.id;
        setValue(draft?.value ?? (mode === 'cloud' ? config.cloud ?? {mode, baseUrl:'https://gateway.joyhouse.chat/v1', imageModel:pick('image')??'gpt-image-2', videoModel:pick('video')??'kling-video-v3', configured:false, protocol:'openai-media-v1'} : config.custom ?? {...config, mode}));
        setKey(draft?.key ?? ''); setDirty(true); setMessage('');
    }
    async function run(test: boolean) {
        setBusy(true);
        try {
            if (test) {
                const result = await api<{models: string[];imageModelAvailable?:boolean;videoModelAvailable?:boolean}>('media.test');
                setModels(result.models);setMessage(`${t(result.imageModelAvailable===false || result.videoModelAvailable===false?'MEDIA_MODEL_UNAVAILABLE':'gatewayConnectionOK')} ${result.models.join(' · ')}`); changed();
            } else {
                await api('media.configure', {mode, baseUrl:value.baseUrl, protocol:value.protocol, imageModel:value.imageModel, videoModel:value.videoModel, ...(mode === 'custom' ? {apiKey:key} : {})});
                drafts.current = {}; setKey(''); setDirty(false); changed(); setMessage(t('saved'));
            }
        } catch (e) { const code = e instanceof Error ? e.message : ''; setMessage(Object.hasOwn(zh, code) ? t(code as Key) : t('AIAI_CONNECTION_FAILED')); }
        finally { setBusy(false); }
    }
    return <details id={expanded?'creator-global-media-provider':'creator-media-provider'} open={expanded || undefined}><summary>{t('mediaGateway')} · {t(config.mode === 'cloud' ? 'cloudGateway' : 'customGateway')} · {config.configured ? t('configured') : t(config.mode === 'cloud' ? 'cloudGatewayUnavailable' : 'notConfigured')}</summary>
        <fieldset disabled={busy}><p className="muted">{t('gatewayGlobalHelp')}</p><label className="field">{t('gatewayMode')}<select value={mode} onChange={e => choose(e.target.value as 'cloud' | 'custom')}><option value="custom">{t('customGateway')}</option><option value="cloud">{t('cloudGateway')}</option></select></label>
        {mode === 'custom' ? <><p>{t('providerHelp')}</p><label className="field">{t('baseUrl')}<input value={value.baseUrl} onChange={e => edit({baseUrl:e.target.value})}/></label>
        <label className="field">API Key<input type="password" autoComplete="off" placeholder={value.configured ? t('gatewayKeySaved') : t('gatewayKeyNeeded')} value={key} onChange={e => {setKey(e.target.value);setDirty(true);}}/></label>
        <details><summary>{t('gatewayProtocol')}</summary><select aria-label={t('gatewayProtocol')} value={value.protocol ?? 'aiai-v1'} onChange={e => edit({protocol:e.target.value as 'aiai-v1' | 'openai-media-v1'})}><option value="openai-media-v1">{t('gatewayOpenAI')}</option><option value="aiai-v1">{t('gatewayLegacy')}</option></select><p>{t('gatewayProtocolHelp')}</p></details></> : <><p>{t('cloudGatewayHelp')}</p><p>gateway.joyhouse.chat · {value.configured ? t('configured') : t('cloudGatewayUnavailable')}</p>
        <div className="actions"><a href="https://gateway.joyhouse.chat/tokens" target="_blank" rel="noreferrer">{t('manageCloudAuthorization')}</a><button type="button" onClick={()=>void cloudAction('status')}>{t('checkCloudAuthorization')}</button>{value.configured && <button type="button" onClick={()=>void cloudAction('disconnect')}>{t('disconnectCloud')}</button>}</div>
        {authorization && <p role="status">{t(authorization.state==='ready'?'cloudReady':authorization.state==='expired'?'CLOUD_AUTH_EXPIRED':authorization.state==='exhausted'?'cloudExhausted':'cloudGatewayUnavailable')}{'used' in authorization && <><br/>{authorization.name} · {t('cloudQuota')} {authorization.available??t('cloudNoTokenLimit')}{authorization.accountAvailable!==null && <> · {t('cloudAccountQuota')} {authorization.accountAvailable}</>}{authorization.expiresAt>0 && <> · {t('cloudExpiry')} {new Date(authorization.expiresAt*1000).toLocaleDateString()}</>}</>}</p>}
        <details><summary>{t('connectCloudAuthorization')}</summary><p>{t('cloudAuthorizationHelp')}</p><label className="field">{t('cloudDeviceToken')}<input type="password" autoComplete="off" value={cloudToken} onChange={e=>setCloudToken(e.target.value)}/></label><button type="button" disabled={!cloudToken.trim()} onClick={()=>void cloudAction('connect')}>{t('connectCloudAuthorization')}</button><p className="muted">{t('cloudDisconnectHelp')}</p></details></>}
        {(['imageModel','videoModel'] as const).map(field => {
            const kind=field==='imageModel'?'image':'video';
            const entries=catalog?.models.filter(m=>m.kind===kind)??[];
            const choices=mode==='cloud'?(catalog?entries.filter(m=>!models.length || config.mode!=='cloud' || m.available).map(m=>m.id):[value[field]]):models;
            return <label className="field" key={field}>{t(field)}{mode==='cloud'?<select value={value[field]} onChange={e=>edit({[field]:e.target.value})}>{!choices.includes(value[field]) && <option value={value[field]} disabled>{value[field]} · {t('MEDIA_MODEL_UNAVAILABLE')}</option>}{choices.map(id=><option key={id} value={id}>{id}</option>)}</select>:<><input list={`creator-${field}-models`} value={value[field]} onChange={e=>edit({[field]:e.target.value})}/><datalist id={`creator-${field}-models`}>{choices.map(id=><option key={id} value={id}/>)}</datalist></>}{mode==='cloud' && <small>{t(catalog?.source==='gateway'?'catalogFromGateway':catalog?.source==='cached'?'catalogFromCache':'catalogBuiltin')}{entries.find(m=>m.id===value[field])?.status==='experimental' && <> · {t('modelUnverified')}</>}</small>}{mode==='custom' && <small>{t('customModelHelp')}</small>}</label>;
        })}
        <div className="actions"><button onClick={() => void run(false)}>{t('save')}</button><button disabled={dirty || !config.configured} onClick={() => void run(true)}>{t('testProvider')}</button></div>
        {dirty && <p>{t('gatewaySaveFirst')}</p>}</fieldset>{message && <p role="status">{message}</p>}</details>;
}

function XImageReuse({api,project,slot,t,act}:{api:ClientApi;project:Project;slot:string;t:Translate;act:(method:string,data?:Record<string,unknown>)=>Promise<void>}):React.JSX.Element {
    const [images,setImages]=useState<{projectId:string;title:string;assetId:string;slot:string;created:string}[]>([]),[selected,setSelected]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState('');
    return <details><summary>{t('xReuse')}</summary><p>{t('xImageReuseHelp')}</p><button disabled={loading} onClick={()=>{setLoading(true);setError('');void api<typeof images>('media.x.images',{projectId:project.id,identityId:project.identityId}).then(setImages).catch(()=>setError(t('networkError'))).finally(()=>setLoading(false));}}>{t('xReuseLoad')}</button><label className="field">{t('xReuseSelect')}<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{t('xReuseSelect')}</option>{images.map(image=><option key={image.assetId} value={image.assetId}>{image.title} · {image.slot} · {new Date(image.created).toLocaleString()}</option>)}</select></label><button disabled={!images.some(i=>i.assetId===selected)} onClick={()=>{const image=images.find(i=>i.assetId===selected);if(image)void act('media.x.reuse',{slot,sourceProjectId:image.projectId,assetId:image.assetId});}}>{t('xReuseImport')}</button>{error&&<p role="status">{error}</p>}</details>;
}

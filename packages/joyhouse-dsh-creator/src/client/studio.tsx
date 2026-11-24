import { PublicationEditor } from './publication.tsx';
import { SeriesWorkspace } from './series.tsx';
import { seriesChanged, videoPolicy, EPISODE_PLATFORMS, episodePlatform, sameEpisode } from '../series.ts';
import { References } from './references.tsx';
import { XEditor, XExport } from './x-posts.tsx';
import { xReady } from '../x-posts.ts';
import { isVideoFormat, isXFormat } from '../contracts.ts';
import { EditingProvider } from './text-field.tsx';
import { storyboardCurrent } from '../storyboard.ts';
import { layoutCurrent } from '../layout.ts';
import { reviewed } from '../workflow.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { StudioState, ModelOption, RequestData, Job, Format } from '../contracts.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
import { CSS } from './styles.ts';
import { ProfileForm, TopicForm, GenerationPanel, JobCard, ProjectEditor } from './panels.tsx';
import { StoryboardEditor } from './storyboard.tsx';
import { LayoutEditor } from './layout.tsx';
import { ProductionPanel } from './production.tsx';
import { PipelineWorkspace } from './pipeline.tsx';
import { Workflow, Review } from './workflow.tsx';
import { stage } from '../workflow.ts';
type View = 'series' | 'overview' | 'references' | 'topics' | 'projects' | 'jobs' | 'profile' | 'pipeline';
export function Studio({ api, t, close, controls, visible=true }: {
    visible?:boolean;
    api: ClientApi;
    t: Translate;
    close: () => void;
    controls: ReactNode;
}): React.JSX.Element {
    const lock = useRef(false), alive = useRef(true), readSeq = useRef(0);
    const [state, setState] = useState<StudioState | null>(null), [models, setModels] = useState<ModelOption[]>([]), [identityId, setIdentity] = useState(''), [view, setView] = useState<View>('overview'), [creating, setCreating] = useState(false), [projectId, setProject] = useState(''), [selected, setSelected] = useState<string[]>([]), [format, setFormat] = useState<Format>('xiaohongshu'), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [planDirty, setPlanDirty] = useState(false), [storyDirty, setStoryDirty] = useState(false), [layoutDirty, setLayoutDirty] = useState(false), [voiceDirty,setVoiceDirty]=useState(false), [storyEpoch, setStoryEpoch] = useState(0), [editorEpoch, setEditorEpoch] = useState(0), [message, setMessage] = useState(''), [error, setError] = useState(false);
    const [publicationDirty,setPublicationDirty]=useState(false),[seriesTab,setSeriesTab]=useState<'record'|'publish'>('record');
    const [seriesId,setSeriesId]=useState(''),[seriesSeasonId,setSeriesSeasonId]=useState(''),[seriesEpisodeId,setSeriesEpisodeId]=useState('');
    const [selectedChapter,setSelectedChapter] = useState('');
    useEffect(()=>setSelectedChapter(''),[projectId]);
    const [creationStep, setCreationStep] = useState(0), mainRef = useRef<HTMLElement>(null);
    const current = useRef(state);
    current.current = state;
    const identity = state?.identities.find(i => i.id === identityId) ?? null, project = state?.projects.find(p => p.id === projectId && p.identityId === identityId) ?? null;
    // Director stages are reviewed inside the video-making workspace, not as loose candidates.
    const references = state?.references.filter(r => r.identityId === identityId) ?? [], topics = state?.topics.filter(r => r.identityId === identityId) ?? [], projects = state?.projects.filter(r => r.identityId === identityId) ?? [], jobs = state?.jobs.filter(r => r.identityId === identityId && r.kind !== 'creative' && r.kind !== 'script') ?? [];
    const unsaved = publicationDirty || dirty || planDirty || storyDirty || layoutDirty || voiceDirty;
    const inProject = view === 'projects' && !!project;
    useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; }, [projectId, creationStep]);
    useEffect(() => { if (message && !error) { const timer = setTimeout(() => setMessage(''), 3500); return () => clearTimeout(timer); } }, [message, error]);
    const running = state?.jobs.some(j => j.status === 'running') ?? false;
    function tell(text: string, isError = false): void { setMessage(text); setError(isError); }
    function explain(e: unknown): string { const code = e instanceof Error ? e.message : ''; return Object.hasOwn(zh, code) ? t(code as Key) : t('networkError'); }
    async function reload(): Promise<void> { const seq = ++readSeq.current; const next = await api<StudioState>('state'); if (alive.current && seq === readSeq.current) {
        current.current = next;
        setState(next);
        setSelected(ids => ids.filter(id => next.references.some(r => r.id === id)));
    } }
    async function loadModels(): Promise<void> { try {
        const next = await api<ModelOption[]>('models');
        if (alive.current)
            setModels(next);
    }
    catch (e) {
        if (alive.current)
            tell(explain(e), true);
    } }
    function leave(action: () => void): void { if (lock.current) {
        tell(t('busy'));
        return;
    } if ((publicationDirty || dirty || planDirty || storyDirty || layoutDirty || voiceDirty) && !confirm(t('unsaved')))
        return; setPublicationDirty(false); setDirty(false); setPlanDirty(false); setStoryDirty(false); setLayoutDirty(false); setVoiceDirty(false); setMessage(''); action(); }
    useEffect(() => { alive.current = true; void reload().catch(e => tell(explain(e), true)); void loadModels(); return () => { alive.current = false; readSeq.current++; }; }, []);
    useEffect(() => { if (!running)
        return; let stopped = false; const timer = setInterval(() => { if (!lock.current && !stopped)
        void reload().catch(e => { if (!stopped)
            tell(explain(e), true); }); }, 1500); return () => { stopped = true; clearInterval(timer); }; }, [running]);
    async function mutate(method: string, data: RequestData): Promise<{
        id: string;
    } | null> {
        if(voiceDirty&&(method.startsWith('project.')||method==='job.adopt')){tell(t('saveVoiceFirst'),true);return null;}
        if (lock.current || !current.current)
            return null;
        lock.current = true;
        setBusy(true);
        try {
            const r = await api<{
                id: string;
            }>(method, { ...data, version: current.current.version, operationId: crypto.randomUUID() });
            await reload();
            tell(t('saved'));
            return r;
        }
        catch (e) {
            try {
                await reload();
            }
            catch { /* 保留已加载的内容供用户重试。 */ }
            tell(explain(e), true);
            return null;
        }
        finally {
            lock.current = false;
            if (alive.current)
                setBusy(false);
        }
    }
    function navigate(next: View): void { leave(() => { setView(next); setProject(''); }); }
    function selectIdentity(id: string): void { leave(() => { setIdentity(id); setView('overview'); setProject(''); setSelected([]); setSeriesId(''); setSeriesSeasonId(''); setSeriesEpisodeId(''); setSeriesTab('record'); setCreating(false); }); }
    async function download(kind: 'md' | 'json' | 'srt' = 'md'): Promise<void> { if (!project)
        return; try {
        const result = await api<{
            name: string;
            markdown: string; json: string; srt: string;
        }>(kind === 'md' ? 'export' : 'export.production', { id: project.id, identityId });
        const url = URL.createObjectURL(new Blob([kind === 'md' ? result.markdown : result[kind]], { type: kind === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8' })), link = document.createElement('a');
        link.href = url;
        link.download = (result.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 80) || 'draft') + '.' + kind;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        tell(t('downloaded'));
    }
    catch (e) {
        tell(explain(e), true);
    } }
    function adopt(job: Job): void { if(publicationDirty){tell(t('saveFirst'),true);return;} if(voiceDirty){tell(t('saveVoiceFirst'),true);return;} if (planDirty || (layoutDirty && job.kind !== 'layout') || (storyDirty && job.kind !== 'storyboard')) { tell(t('saveFirst'), true); return; } if ((publicationDirty || dirty || planDirty || storyDirty || layoutDirty || voiceDirty) && !confirm(t('unsaved')))
        return; if (!confirm(t(job.kind === 'style' ? 'styleConfirm' : job.kind === 'storyboard' ? 'storyboardConfirm' : 'draftConfirm')))
        return; void mutate('job.adopt', { identityId, id: job.id }).then(r => { if (r) {
        setDirty(false);
        setStoryDirty(false); setLayoutDirty(false); setVoiceDirty(false);
        if(job.chapterId)setSelectedChapter(job.chapterId);
        setStoryEpoch(n => n + 1);
        setEditorEpoch(n => n + 1);
    } }); }
    function renderJob(job: Job): React.JSX.Element { return <JobCard xPosts={isXFormat(state?.projects.find(p=>p.id===job.projectId)?.format)} key={job.id} job={job} t={t} busy={busy} onAdopt={() => adopt(job)} onCancel={() => void mutate('job.cancel', { identityId, id: job.id })}/>; }
    function generator(kind: 'style' | 'topics' | 'draft' | 'storyboard' | 'layout'): React.JSX.Element { return <GenerationPanel key={`${identityId}-${projectId}-${kind}-${selected.join(',')}`} t={t} kind={kind} identityId={identityId} project={project} chapterId={selectedChapter} onChapterChange={setSelectedChapter} referenceIds={selected} models={models} busy={busy || ((kind === 'draft' || kind === 'storyboard' || kind === 'layout') && (dirty || planDirty || storyDirty || layoutDirty || voiceDirty || publicationDirty))} running={running} mutate={mutate} reload={() => void loadModels()} started={() => { tell(t('generating')); }}/>; }
    function workspace(): React.JSX.Element | null {
        if (!project) return null;
        const video = isVideoFormat(project.format), x = isXFormat(project.format);
        const long = project.format==='youtube-video';
        const linkedSeries=state?.series?.find(s=>s.id===project.series?.seriesId),policy=videoPolicy(project);
        const labels = [x?'xDraft':long?'longDraft':'createDraft', x?'xPostsStage':long?'longStoryboard':video ? 'createStoryboard' : 'createLayout', x?'xImages':'createMedia', x?'xPreviewExport':long?'longExport':'createExport'] as const;
        const help = [x?'xDraftHelp':long?'longDraftHelp':'createDraftHelp', x?'xPostsHelp':long?'longStoryboardHelp':video ? 'createStoryboardHelp' : 'createLayoutHelp', x?'xImagesHelp':video ? 'createMediaHelp' : 'createPageMediaHelp', x?'xExportHelp':long?'longExportHelp':'createExportHelp'] as const;
        const ready = creationStep === 0 ? !!project.revisions.length && !!project.plans?.at(-1)?.outline : creationStep === 1 ? (video ? storyboardCurrent(project) && !!project.storyboards?.at(-1)?.shots.length : x ? xReady(project) : layoutCurrent(project)) : true;
        return <EditingProvider key={project.id} api={api} project={project} models={models} t={t} activity={`${creationStep}-${visible}`} refreshModels={() => void loadModels()}><div className="creation-workspace">
            <div className="project-toolbar"><button onClick={() => leave(() => { if (project.format === 'promo-video') setView('pipeline'); setProject(''); })}>← {t(project.format === 'promo-video' ? 'pipelineBack' : 'returnProjects')}</button><small>{t(project.format === 'video-script' ? 'videoScript' : project.format)}</small><details><summary>{t('xDerive')}</summary>{(['x-post','x-thread'] as const).map(format=><button key={format} disabled={busy||unsaved||!project.revisions.length} onClick={()=>void mutate('project.derive',{identityId,id:project.id,format,baseRevision:project.revisions.at(-1)?.id,basePlan:project.plans?.at(-1)?.id??null,baseStoryboard:project.storyboards?.at(-1)?.id??null,baseLayout:project.layouts?.at(-1)?.id??null}).then(result=>{if(result){setProject(result.id);setCreationStep(1);}})}>{t(format)}</button>)}</details></div>
            {project.series&&<section className="card"><div className="actions"><button onClick={()=>leave(()=>{setSeriesTab('record');setSeriesId(project.series!.seriesId);setSeriesSeasonId(project.series!.seasonId);setSeriesEpisodeId(project.series!.episodeId);setView('series');setProject('');})}>{t('seriesBack')}</button><strong>{project.series.snapshot.seriesTitle} · {project.series.snapshot.seasonTitle} · {project.series.snapshot.episodeNumber}</strong></div><p>{t(episodePlatform(project)!)}{policy&&<> · {t('seriesDurationTarget')} {policy.min}—{policy.max} s</>}</p>{seriesChanged(project,linkedSeries)&&<div role="status"><strong>{t('seriesNeedsUpdate')}</strong><p>{t('seriesSourceHelp')}</p><button disabled={busy||unsaved||!linkedSeries} onClick={()=>void mutate('series.sync',{identityId,id:project.id,seriesId:project.series!.seriesId,baseSeries:linkedSeries?.revisions.at(-1)?.id,baseRevision:project.revisions.at(-1)?.id??null,basePlan:project.plans?.at(-1)?.id??null})}>{t('seriesSync')}</button></div>}<details><summary>{t('seriesFrozen')}</summary><p>{project.series.snapshot.episode.question}</p><p>{project.series.snapshot.episode.judgment}</p><p>{project.series.snapshot.episode.evidence}</p><p>{project.series.snapshot.episode.gaps}</p></details></section>}
            {project.series&&<nav className="episode-navigation" aria-label={t('episodeWorkspace')}><button onClick={()=>leave(()=>{setSeriesTab('record');setSeriesId(project.series!.seriesId);setSeriesSeasonId(project.series!.seasonId);setSeriesEpisodeId(project.series!.episodeId);setView('series');setProject('');})}>{t('experimentRecord')}</button>{EPISODE_PLATFORMS.map(platform=><button key={platform} aria-current={episodePlatform(project)===platform?'page':undefined} onClick={()=>leave(()=>{const p=projects.find(p=>sameEpisode(p,project)&&episodePlatform(p)===platform);if(p){setProject(p.id);setCreationStep(0);}else if(linkedSeries)void mutate('series.variant',{identityId,seriesId:linkedSeries.id,baseSeries:linkedSeries.revisions.at(-1)!.id,seasonId:project.series!.seasonId,episodeId:project.series!.episodeId,platform}).then(r=>{if(r){setProject(r.id);setCreationStep(0);}});})}>{t(platform)}</button>)}<button onClick={()=>leave(()=>{setSeriesTab('publish');setSeriesId(project.series!.seriesId);setSeriesSeasonId(project.series!.seasonId);setSeriesEpisodeId(project.series!.episodeId);setView('series');setProject('');})}>{t('publicationPrep')}</button></nav>}
            {project.derivedFrom&&<details><summary>{t('xDerived')} · {project.derivedFrom.title}</summary><p>{project.derivedFrom.format} · {project.derivedFrom.revisionId}</p></details>}
            <nav className="creation-steps" aria-label={t('creationFlow')}>{labels.map((label, i) => <button key={label} aria-current={creationStep === i ? 'step' : undefined} onClick={() => setCreationStep(i)}>{i + 1}. {t(label)}</button>)}</nav>
            <div className="step-guide"><h2>{t(labels[creationStep]!)}</h2><p>{t(help[creationStep]!)}</p></div>
            <div hidden={creationStep !== 0}>
                <Workflow compact key={project.id} project={project} t={t} busy={busy || voiceDirty || publicationDirty} unsaved={unsaved} mutate={mutate} dirty={setPlanDirty}/>
                <ProjectEditor focused key={`${project.id}-${editorEpoch}`} project={project} t={t} busy={busy || voiceDirty || publicationDirty} exportBlocked={unsaved} mutate={mutate} dirty={() => setDirty(true)} clean={() => { setDirty(false); setEditorEpoch(n => n + 1); }} onExport={() => void download()}/>
                <details className="generation-drawer"><summary>{t('generateDraft')}</summary>{generator('draft')}{jobs.filter(j => j.projectId === project.id && j.kind === 'draft').slice(-1).map(renderJob)}</details>
            </div>
            {!video && !x && <div hidden={creationStep !== 1}><LayoutEditor key={`${project.id}-${storyEpoch}`} project={project} mutate={mutate} t={t} busy={busy || voiceDirty || dirty || planDirty} dirty={setLayoutDirty}/></div>}
            {x && <div hidden={creationStep !== 1}><XEditor key={`${project.id}-${storyEpoch}`} project={project} mutate={mutate} t={t} busy={busy||dirty||planDirty} dirty={setLayoutDirty}/></div>}
            <ProductionPanel step={creationStep} key={`media-${project.id}`} project={project} api={api} t={t} disabled={busy || publicationDirty || dirty || planDirty || storyDirty || layoutDirty} visible={visible} voiceDirty={voiceDirty} onVoiceDirty={setVoiceDirty} storyboard={video ? renderMedia => <StoryboardEditor mode={creationStep === 2 ? 'media' : 'edit'} key={`${project.id}-${storyEpoch}`} project={project} selectedChapter={selectedChapter} onChapterChange={setSelectedChapter} t={t} busy={busy || voiceDirty || publicationDirty} unsaved={unsaved} mutate={mutate} dirty={setStoryDirty} onExport={kind => void download(kind)} renderMedia={renderMedia}/> : undefined}/>
            <div hidden={creationStep !== 1}><details className="generation-drawer" open={video ? !project.storyboards?.length : !project.layouts?.length}><summary>{t(x ? 'xGenerate' : video ? 'generateStoryboard' : 'generateLayout')}</summary>{video ? generator('storyboard') : generator('layout')}{jobs.filter(j => j.projectId === project.id && j.kind === (video ? 'storyboard' : 'layout')).slice(-1).map(renderJob)}</details></div>
            <section className="card" hidden={creationStep !== 3}><h3>{t('reviewTitle')}</h3><Review key={`${project.plans?.at(-1)?.id}-${project.revisions.at(-1)?.id}-${project.storyboards?.at(-1)?.id}-${project.layouts?.at(-1)?.id}`} project={project} t={t} busy={busy || unsaved} mutate={mutate}/><div className="actions"><button hidden={x} disabled={busy || unsaved || !reviewed(project)} onClick={() => void download()}>{t('export')}</button>{video && <details><summary>{t('productionFiles')}</summary><button disabled={busy || unsaved || !reviewed(project)} onClick={() => void download('json')}>{t('exportProduction')}</button><button disabled={busy || unsaved || !reviewed(project)} onClick={() => void download('srt')}>{t('exportSubtitles')}</button></details>}</div></section>
            {project.series&&<div hidden={creationStep!==3}><PublicationEditor project={project} api={api} t={t} busy={busy||voiceDirty||dirty||planDirty||storyDirty||layoutDirty} unsaved={unsaved} mutate={mutate} dirty={setPublicationDirty} visible={visible&&creationStep===3}/></div>}
            {x && <div hidden={creationStep!==3}><XExport visible={visible && creationStep===3} project={project} api={api} disabled={busy||unsaved} t={t}/></div>}
            <footer className="creation-next">{unsaved ? <span>{t(voiceDirty ? 'saveVoiceFirst' : creationStep === 0 ? 'saveDraftStep' : creationStep === 1 || creationStep === 2 ? 'saveBoardStep' : 'saveFirst')}</span> : <span>{t(ready ? 'stepReady' : 'completeStep')}</span>}<div className="actions">{creationStep > 0 && <button onClick={() => setCreationStep(creationStep - 1)}>{t('previousStep')}</button>}{creationStep < 3 && <button className="primary" disabled={busy || unsaved || !ready} onClick={() => setCreationStep(creationStep + 1)}>{t('nextStep')} · {t(labels[creationStep + 1]!)}</button>}</div></footer>
        </div></EditingProvider>;
    }
    return <section className="creator" aria-labelledby="creator-title"><style>{CSS}</style>
 <header><div><h1 id="creator-title">{inProject ? project.title : t('title')}</h1><small>{identity?.name ?? t('subtitle')} · {t(unsaved ? 'dirty' : 'local')}</small></div><div className="actions">{controls}<button disabled={busy||voiceDirty} onClick={() => void reload().then(() => loadModels()).catch(e => tell(explain(e), true))}>{t('refresh')}</button><button type="button" className="close" title={t('close')} aria-label={t('close')} onClick={close}>×</button></div></header>
 <div className="body">{identity && !creating && !inProject && <nav aria-label={t('title')}><button onClick={() => selectIdentity('')}>← {t('back')}</button>{(['overview', 'series', 'pipeline', 'references', 'topics', 'projects', 'jobs', 'profile'] as const).map(v => <button key={v} aria-current={view === v} onClick={() => navigate(v)}>{t(v)}</button>)}<p className="nav-foot">{t('privacy')}</p></nav>}
 <main ref={mainRef}>{message && (error || !unsaved) && <div role="status" className={'notice' + (error ? ' error' : '')}>{message}</div>}{!state ? <div className="empty"><p>{t('loading')}</p><button onClick={() => void reload().catch(e => tell(explain(e), true))}>{t('retry')}</button></div> : creating || view === 'profile' ? <ProfileForm api={api} models={models} refreshModels={() => void loadModels()} key={creating ? 'new' : identityId} identity={creating ? null : identity} t={t} busy={busy} mutate={mutate} dirty={() => setDirty(true)} done={id => { setDirty(false); setIdentity(id); setCreating(false); setView('overview'); }} cancel={() => leave(() => { setCreating(false); setView('overview'); })}/> : !identity ? <>
 <div className="top"><h2>{t('back')}</h2><button className="primary" onClick={() => leave(() => setCreating(true))}>{t('newIdentity')}</button></div>{!state.identities.length ? <div className="empty"><h2>{t('empty')}</h2><p>{t('emptyHelp')}</p><button className="primary" onClick={() => setCreating(true)}>{t('newIdentity')}</button></div> : <div className="cards">{state.identities.map(i => <section key={i.id} className="card"><h3>{i.name}</h3><span className="tag">{i.platform}</span><p>{i.positioning || t('subtitle')}</p><small>{state.projects.filter(p => p.identityId === i.id).length} {t('projectCount')}</small><div className="actions"><button onClick={() => selectIdentity(i.id)}>{t('open')}</button></div></section>)}</div>}<p className="muted">{t('privacy')}</p>
 </> : view === 'pipeline' ? <PipelineWorkspace key={identityId} identityId={identityId} projects={projects.filter(p => p.format === 'promo-video')} referenceIds={selected} api={api} models={models} mutate={mutate} t={t} busy={busy} unsaved={unsaved} dirty={() => setDirty(true)} clean={() => setDirty(false)} storyDirty={storyDirty} onStoryDirty={setStoryDirty} leave={leave} openProject={(id, step) => leave(() => { setProject(id); setView('projects'); setCreationStep(step); })}/> : view === 'overview' ? <><div className="top"><h2>{identity.name}</h2><button onClick={() => navigate('profile')}>{t('editProfile')}</button></div><p>{identity.positioning}</p><div className="cards">{(['references', 'topics', 'projects'] as const).map((v, n) => <section className="card" key={v}><h3>{t(v)}</h3><p>{[references.length, topics.length, projects.length][n]}</p><button onClick={() => navigate(v)}>{t('open')}</button></section>)}</div><p className="muted">{t('candidateNote')}</p>{jobs.filter(j => j.status === 'running').map(renderJob)}</> : view === 'series' ? <SeriesWorkspace key={identityId} initialSeriesId={seriesId} initialSeasonId={seriesSeasonId} initialEpisodeId={seriesEpisodeId} initialTab={seriesTab} api={api} models={models} jobs={jobs} reload={reload} identityId={identityId} series={state.series??[]} projects={projects} references={references} t={t} busy={busy} mutate={mutate} dirty={()=>setDirty(true)} clean={()=>setDirty(false)} openProject={(id,step=0)=>leave(()=>{setProject(id);setView('projects');setCreationStep(step);})}/> : view === 'references' ? <References key={identityId} identityId={identityId} references={references} selected={selected} onSelection={setSelected} t={t} busy={busy} mutate={mutate} dirty={()=>setDirty(true)} clean={()=>setDirty(false)} onError={m=>tell(m,true)} analysis={<>{generator('style')}{jobs.filter(j=>j.kind==='style').slice(-3).reverse().map(renderJob)}</>}/> : view === 'topics' ? <><h2>{t('topics')}</h2><div className="cols"><div><TopicForm t={t} identityId={identityId} busy={busy} mutate={mutate} dirty={() => setDirty(true)} clean={() => setDirty(false)}/><label className="field">{t('format')}<select value={format} onChange={e => setFormat(e.target.value as Format)}><option value="xiaohongshu">{t('xiaohongshu')}</option><option value="article">{t('article')}</option><option value="x-post">{t('x-post')}</option><option value="x-thread">{t('x-thread')}</option><option value="youtube-video">{t('youtube-video')}</option><option value="video-script">{t('videoScript')}</option></select></label>{!topics.length && <p className="muted">{t('noTopics')}</p>}{topics.map(topic => <section className="card" key={topic.id}><h3>{topic.title}</h3><p>{topic.brief}</p><button disabled={busy} onClick={() => leave(() => { void mutate('project.create', { identityId, topicId: topic.id, format, referenceIds: selected }).then(r => { if (r) {
            setProject(r.id);
            setCreationStep(0);
            setView('projects');
        } }); })}>{t('newProject')}</button></section>)}</div><div>{generator('topics')}{jobs.filter(j => j.kind === 'topics').slice(-3).reverse().map(renderJob)}</div></div></> : view === 'projects' ? project ? workspace() : <><h2>{t('projects')}</h2>{!projects.length ? <div className="empty"><p>{t('noProjects')}</p><button onClick={() => navigate('topics')}>{t('topics')}</button></div> : <div className="cards">{projects.map(p => <section className="card" key={p.id}><h3>{p.title}</h3><span className="tag">{t(stage(p))}</span><p>{t(p.videoPlatform??(p.format === 'video-script' ? 'videoScript' : p.format))}</p>{p.series&&<small>{p.series.snapshot.seriesTitle} · {p.series.snapshot.seasonTitle} · {p.series.snapshot.episodeNumber}</small>}<small>{t('snapshot')} v{p.profile.revision} · {p.revisions.length} {t('revision')}</small><div className="actions"><button onClick={() => leave(() => { setProject(p.id); setCreationStep(!p.revisions.length || !p.plans?.at(-1)?.outline ? 0 : (isVideoFormat(p.format) ? storyboardCurrent(p) : layoutCurrent(p)) ? 2 : 1); if (p.format === 'promo-video') setView('pipeline'); })}>{t('open')}</button></div></section>)}</div>}</> : <><h2>{t('jobs')}</h2><p className="muted">{t('candidateNote')}</p>{!jobs.length && <p>{t('none')}</p>}{[...jobs].reverse().map(renderJob)}</>}
 </main></div></section>;
}

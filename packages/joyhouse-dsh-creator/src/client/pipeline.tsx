import { ProjectEditor } from './panels.tsx';
import type { Mutate } from './panels.tsx';
import { StoryboardEditor } from './storyboard.tsx';
import { storyboardCurrent } from '../storyboard.ts';
import { useEffect, useRef, useState } from 'react';
import type { ModelOption, Project } from '../contracts.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
import { STAGES } from '../pipeline/content.ts';
import type { BeatKind, Brief, Direction, Mode, PipelineView, Stage, StageView, TextStage } from '../pipeline/content.ts';

const STAGE_LABEL: Record<Stage, Key> = { brief: 'stageBrief', creative: 'stageCreative', script: 'stageScript', storyboard: 'stageStoryboard', visuals: 'stageVisuals', motion: 'stageMotion', edit: 'stageEdit', post: 'stagePost', final: 'stageFinal' };
const STATUS_LABEL: Record<StageView['status'], Key> = { done: 'stageDone', idle: 'stageIdle', running: 'stageRunning', candidate: 'stageCandidate', attention: 'stageAttention', later: 'stageLater' };
const RUN_LABEL: Record<'running' | 'done' | 'stopped' | 'attention', Key> = { running: 'generating', done: 'stageDone', stopped: 'cancelled', attention: 'stageAttention' };
const BEAT_LABEL: Record<BeatKind, Key> = { hook: 'beatHook', problem: 'beatProblem', solution: 'beatSolution', proof: 'beatProof', cta: 'beatCta' };
const DIRECTION_FIELDS: readonly (readonly [keyof Direction, Key])[] = [['angle', 'dirAngle'], ['message', 'dirMessage'], ['hook', 'dirHook'], ['mood', 'dirMood'], ['structure', 'dirStructure'], ['subject', 'dirSubject'], ['style', 'dirStyle'], ['avoid', 'dirAvoid']];
const BRIEF_FIELDS: readonly (readonly [keyof Brief, Key, 'input' | 'area' | 'number' | 'ratio', number])[] = [
    ['title', 'briefTitle', 'input', 120], ['product', 'briefProduct', 'area', 500], ['sellingPoints', 'briefSellingPoints', 'area', 2000], ['audience', 'briefAudience', 'area', 1000],
    ['goal', 'briefGoal', 'area', 1000], ['platform', 'briefPlatform', 'input', 80], ['durationSeconds', 'briefDuration', 'number', 180], ['aspectRatio', 'briefRatio', 'ratio', 0],
    ['callToAction', 'briefCallToAction', 'area', 500], ['facts', 'briefFacts', 'area', 4000], ['forbidden', 'briefForbidden', 'area', 2000], ['tone', 'briefTone', 'area', 500],
];
const REQUIRED: readonly (keyof Brief)[] = ['title', 'product', 'sellingPoints'];
const blankBrief = (): Brief => ({ title: '', product: '', sellingPoints: '', audience: '', goal: '', platform: '', durationSeconds: 30, aspectRatio: '9:16', callToAction: '', facts: '', forbidden: '', tone: '' });
const noteText = (note: string, t: Translate): string => Object.hasOwn(zh, note) ? t(note as Key) : note;

function BriefForm({ initial, submit, t, busy, dirty, clean, cancel }: {
    initial: Brief;
    submit: (value: Brief) => Promise<{ id: string } | null>;
    t: Translate; busy: boolean; dirty: () => void; clean: () => void; cancel?: () => void;
}): React.JSX.Element {
    const [value, setValue] = useState(initial);
    const set = (key: keyof Brief, content: string | number) => { setValue(previous => ({ ...previous, [key]: content })); dirty(); };
    return <form className="card" onSubmit={e => { e.preventDefault(); void submit(value).then(result => { if (result) clean(); }); }}>
        <p className="muted">{t('briefHelp')}</p>
        {BRIEF_FIELDS.map(([key, label, kind, max]) => <label className="field" key={key}>{t(label)}
            {kind === 'input' ? <input disabled={busy} maxLength={max} required={REQUIRED.includes(key)} value={value[key]} onChange={e => set(key, e.target.value)}/>
            : kind === 'area' ? <textarea disabled={busy} maxLength={max} required={REQUIRED.includes(key)} value={value[key]} onChange={e => set(key, e.target.value)}/>
            : kind === 'number' ? <input disabled={busy} type="number" min={10} max={max} step={1} required value={value.durationSeconds} onChange={e => set('durationSeconds', Number(e.target.value))}/>
            : <select disabled={busy} value={value.aspectRatio} onChange={e => set('aspectRatio', e.target.value)}>{['9:16', '16:9', '1:1'].map(ratio => <option key={ratio} value={ratio}>{ratio}</option>)}</select>}
        </label>)}
        <div className="actions"><button className="primary" disabled={busy}>{t('save')}</button>{cancel && <button type="button" disabled={busy} onClick={cancel}>{t('cancel')}</button>}</div>
    </form>;
}

export function PipelineWorkspace({ identityId, projects, referenceIds, api, models, mutate, t, busy, unsaved, dirty, clean, storyDirty, onStoryDirty, leave, openProject }: {
    identityId: string;
    projects: Project[];
    referenceIds: string[];
    api: ClientApi;
    models: ModelOption[];
    mutate: Mutate;
    t: Translate;
    busy: boolean;
    unsaved: boolean;
    dirty: () => void;
    clean: () => void;
    storyDirty: boolean;
    onStoryDirty: (value: boolean) => void;
    leave: (action: () => void) => void;
    openProject: (id: string, step: number) => void;
}): React.JSX.Element {
    const [projectId, setProjectId] = useState(''), [creating, setCreating] = useState<Mode | null>(null), [editing, setEditing] = useState(false);
    const [view, setView] = useState<PipelineView | null>(null), [tab, setTab] = useState<Stage>('brief');
    const [selection, setSelection] = useState(''), [consent, setConsent] = useState(false), [feedback, setFeedback] = useState('');
    const alive = useRef(true);
    const project = projects.find(item => item.id === projectId) ?? null;
    const model = models.find(item => JSON.stringify([item.provider, item.model]) === selection);
    const running = view?.stages.some(stage => stage.status === 'running') ?? false;
    const stage = (name: Stage): StageView | undefined => view?.stages.find(item => item.stage === name);
    async function refresh(): Promise<void> {
        if (!projectId) { setView(null); return; }
        try { const next = await api<PipelineView>('pipeline.state', { identityId, id: projectId }); if (alive.current) setView(next); }
        catch { /* A project removed elsewhere simply disappears from the list on the next reload. */ }
    }
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { void refresh(); }, [projectId, project?.plans?.length, project?.revisions.length, project?.storyboards?.at(-1)?.id]);
    useEffect(() => { if (!running) return; const timer = setInterval(() => void refresh(), 1500); return () => clearInterval(timer); }, [projectId, running]);
    // A stage that starts waiting for the user opens by itself, unless unsaved edits would be left behind.
    const pending = view?.stages.find(item => item.status === 'candidate' || item.status === 'attention');
    useEffect(() => { if (pending && !unsaved && !storyDirty) setTab(pending.stage); }, [pending?.stage, pending?.status]);
    useEffect(() => setConsent(false), [selection, feedback]);
    function start(method: 'pipeline.run' | 'pipeline.generate') {
        if (!project || !model) return;
        void mutate(method, { identityId, id: project.id, provider: model.provider, model: model.model, consent, feedback, ...(method === 'pipeline.generate' ? { stage: tab } : {}) }).then(result => { if (result) { setConsent(false); void refresh(); } });
    }
    const select = (name: Stage) => () => leave(() => setTab(name));
    const active = stage(tab), lastRun = view?.runs.at(-1);
    const panel = !view || !project ? null : tab === 'brief' ? editing
        ? <BriefForm key={view.briefs.at(-1)?.id ?? 'brief'} initial={view.briefs.at(-1)!} t={t} busy={busy} dirty={dirty} clean={clean} cancel={() => leave(() => setEditing(false))}
            submit={brief => mutate('pipeline.brief.save', { identityId, id: project.id, baseBrief: view.briefs.at(-1)?.id ?? null, brief })}/>
        : <section className="card"><h3>{t('stageBrief')}</h3><p className="muted">{t('briefEdit')}</p>{BRIEF_FIELDS.filter(([key]) => view.briefs.at(-1)![key] !== '').map(([key, label]) => <p key={key}><strong>{t(label)}</strong> {view.briefs.at(-1)![key]}</p>)}<div className="actions"><button disabled={busy || running} onClick={() => leave(() => setEditing(true))}>{t('briefEditButton')}</button></div></section>
    : tab === 'creative' ? <CreativePanel view={view} identityId={identityId} t={t} busy={busy} mutate={mutate}/>
    : tab === 'script' ? <ScriptPanel view={view} project={project} identityId={identityId} t={t} busy={busy} unsaved={unsaved} mutate={mutate} dirty={dirty} clean={clean}/>
    : <StoryboardPanel view={view} project={project} identityId={identityId} t={t} busy={busy} unsaved={unsaved} mutate={mutate} onStoryDirty={onStoryDirty}/>;
    return <div className="creation-workspace">
        {!project ? <>
            <div className="top"><h2>{t('pipeline')}</h2>{creating && <button onClick={() => leave(() => setCreating(null))}>{t('cancel')}</button>}{!creating && <button className="primary" onClick={() => setCreating('custom')}>{t('pipelineNew')}</button>}</div>
            <p className="muted">{t('pipelineHelp')}</p>
            {creating && <section className="card"><h3>{t('pipelineNew')}</h3><label className="field">{t('pipelineMode')}<select value={creating} onChange={e => setCreating(e.target.value as Mode)}><option value="standard">{t('pipelineStandard')}</option><option value="custom">{t('pipelineCustom')}</option></select></label>
                <BriefForm key={creating} initial={blankBrief()} t={t} busy={busy} dirty={dirty} clean={clean} cancel={() => leave(() => setCreating(null))}
                    submit={brief => mutate('pipeline.create', { identityId, mode: creating, brief, referenceIds })}/></section>}
            {!projects.length && !creating && <div className="empty"><p>{t('pipelineEmpty')}</p></div>}
            <div className="cards">{projects.map(item => <section className="card" key={item.id}><h3>{item.title}</h3><p>{item.topic.brief}</p><div className="actions"><button onClick={() => leave(() => { setProjectId(item.id); setTab('brief'); setEditing(false); })}>{t('pipelineOpen')}</button></div></section>)}</div>
        </> : view && <>
            <div className="project-toolbar"><button onClick={() => leave(() => setProjectId(''))}>← {t('pipelineBack')}</button><small>{t('promo-video')} · {t(view.mode === 'standard' ? 'pipelineStandard' : 'pipelineCustom')}</small></div>
            <nav className="creation-steps" aria-label={t('pipeline')}>{view.stages.map((item, index) => <button key={item.stage} aria-current={tab === item.stage ? 'step' : undefined} disabled={busy || item.status === 'later' || (item.status === 'idle' && view.next !== item.stage)} onClick={select(item.stage)}>{index + 1}. {t(STAGE_LABEL[item.stage])} · {t(STATUS_LABEL[item.status])}</button>)}</nav>
            <div className="step-guide"><h2>{t(STAGE_LABEL[tab])}</h2>{active?.status === 'attention' && <p role="status">{t('stageAttention')} · {noteText(active.note, t)}</p>}{active?.status === 'candidate' && <p>{t('stageCandidate')}</p>}{view.next === null && <p>{t('pipelineComplete')}</p>}</div>
            <div className="cols"><div>{panel}<p className="muted">{t('pipelineLater')}</p></div>
            <section className="card"><h3>{t('pipeline')}</h3>
                <label className="field">{t('model')}<select disabled={busy || running} value={selection} onChange={e => setSelection(e.target.value)}><option value="">{t('model')}</option>{models.map(item => <option key={JSON.stringify([item.provider, item.model])} value={JSON.stringify([item.provider, item.model])}>{item.providerName} / {item.name}</option>)}</select></label>
                {!models.length && <p className="muted">{t('noModel')}</p>}
                <label className="field">{t('pipelineFeedback')}<textarea disabled={busy || running} maxLength={2000} value={feedback} onChange={e => setFeedback(e.target.value)}/><small>{t('pipelineFeedbackHelp')}</small></label>
                <label className="check"><input disabled={busy || running} type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t('pipelineConsent')}</span></label>
                <div className="actions">
                    {running ? <button disabled={busy} onClick={() => void mutate('pipeline.cancel', { identityId, id: project.id }).then(result => { if (result) void refresh(); })}>{t('pipelineStop')}</button> : <>
                        {view.next && <button className="primary" disabled={busy || unsaved || !model || !consent} onClick={() => start('pipeline.run')}>{t(view.mode === 'standard' ? 'pipelineRunAll' : 'pipelineRun')} · {t(STAGE_LABEL[view.next])}</button>}
                        {TEXT(tab) && stage(tab)?.status !== 'idle' && <button disabled={busy || unsaved || !model || !consent} onClick={() => start('pipeline.generate')}>{t('pipelineAgain')}</button>}
                    </>}
                </div>
                {view.next === null && <div className="actions"><button className="primary" disabled={busy || unsaved} onClick={() => openProject(project.id, 2)}>{t('pipelineEnter')}</button></div>}
                {active && active.status !== 'later' && active.status !== 'idle' && <p className="muted">{t('pipelineAttempts')} · {active.attempts}</p>}
                {lastRun && <p role="status">{t('pipelineLastRun')} · {t(RUN_LABEL[lastRun.status])}{lastRun.note && <> · {noteText(lastRun.note, t)}</>}</p>}
            </section></div>
        </>}
    </div>;
}
const TEXT = (value: Stage): value is TextStage => value === 'creative' || value === 'script' || value === 'storyboard';

function CreativePanel({ view, identityId, t, busy, mutate }: { view: PipelineView; identityId: string; t: Translate; busy: boolean; mutate: Mutate }): React.JSX.Element | null {
    const creative = view.creatives.at(-1);
    if (!creative) return <p className="muted">{t('stageIdle')}</p>;
    return <>{creative.directions.map((direction, index) => {
        const inUse = view.adopted.creativeId === creative.id && view.adopted.directionId === direction.id;
        return <section className="card" key={direction.id}><div className="source-head"><h3>{direction.title}</h3>{index === creative.recommended && <span className="tag">{t('pipelineRecommended')}</span>}{inUse && <span className="tag">{t('pipelineInUse')}</span>}</div>
            {DIRECTION_FIELDS.filter(([key]) => direction[key] !== '').map(([key, label]) => <p key={key}><strong>{t(label)}</strong> {direction[key]}</p>)}
            <div className="actions"><button disabled={busy || view.stages.some(item => item.stage === 'creative' && item.status === 'running')} aria-pressed={inUse} onClick={() => void mutate('pipeline.adopt', { identityId, id: view.id, stage: 'creative', candidateId: creative.id, directionId: direction.id })}>{t('pipelineAdoptCreative')}</button></div></section>;
    })}</>;
}

function ScriptPanel({ view, project, identityId, t, busy, unsaved, mutate, dirty, clean }: { view: PipelineView; project: Project; identityId: string; t: Translate; busy: boolean; unsaved: boolean; mutate: Mutate; dirty: () => void; clean: () => void }): React.JSX.Element {
    const adopted = view.scripts.find(item => item.id === view.adopted.scriptId);
    // Only candidates built on the direction in use are shown; older ones belong to a discarded direction.
    const script = adopted ?? view.scripts.findLast(item => item.creativeId === view.adopted.creativeId && item.directionId === view.adopted.directionId);
    const running = view.stages.some(item => item.stage === 'script' && item.status === 'running');
    return <>
        {script && <section className="card"><h3>{t('stageScript')}</h3><p><strong>{t('scriptTitles')}</strong> {script.titleOptions.join(' · ')}</p>
            {script.beats.map(beat => <div key={beat.id}><strong>{t(BEAT_LABEL[beat.beat])} · {beat.seconds} {t('colSeconds')}</strong><p>{t('colNarration')}：{beat.narration}</p>{beat.onScreen && <p>{t('colOnScreen')}：{beat.onScreen}</p>}<p>{t('colVisual')}：{beat.visual}</p></div>)}
            {!adopted && script && <div className="actions"><button disabled={busy || running} onClick={() => void mutate('pipeline.adopt', { identityId, id: view.id, stage: 'script', candidateId: script.id })}>{t('pipelineAdoptScript')}</button></div>}</section>}
        {!script && !adopted && <p className="muted">{t('stageIdle')}</p>}
        {adopted && <ProjectEditor focused key={project.id} project={project} t={t} busy={busy} exportBlocked={unsaved} mutate={mutate} dirty={dirty} clean={clean} onExport={() => { }}/>}
    </>;
}

function StoryboardPanel({ view, project, identityId, t, busy, unsaved, mutate, onStoryDirty }: { view: PipelineView; project: Project; identityId: string; t: Translate; busy: boolean; unsaved: boolean; mutate: Mutate; onStoryDirty: (value: boolean) => void }): React.JSX.Element {
    const candidate = !storyboardCurrent(project) ? view.jobs.findLast(job => job.kind === 'storyboard' && job.status === 'completed' && !job.adopted) : undefined;
    return <>
        {candidate && <section className="card"><div className="actions"><button disabled={busy} onClick={() => void mutate('pipeline.adopt', { identityId, id: view.id, stage: 'storyboard', jobId: candidate.id })}>{t('pipelineAdoptStoryboard')}</button></div></section>}
        <StoryboardEditor mode="edit" key={`${project.id}-${project.storyboards?.at(-1)?.id ?? 'none'}`} project={project} t={t} busy={busy} unsaved={unsaved} mutate={mutate} dirty={onStoryDirty} onExport={() => { }}/>
    </>;
}

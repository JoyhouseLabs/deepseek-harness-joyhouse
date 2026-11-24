import { xReady } from '../x-posts.ts';
import { isVideoFormat, isXFormat } from '../contracts.ts';
import { TextField } from './text-field.tsx';
import { useEffect, useState } from 'react';
import type { Project } from '../contracts.ts';
import { layoutCurrent } from '../layout.ts';
import { storyboardComplete } from '../storyboard.ts';
import { reviewed, stage } from '../workflow.ts';
import type { Translate } from './locales.ts';
import type { Mutate } from './panels.tsx';

export function Workflow({ project, t, busy, unsaved, mutate, dirty, compact = false }: {
    compact?: boolean; project: Project; t: Translate; busy: boolean; unsaved: boolean; mutate: Mutate; dirty: (value: boolean) => void;
}): React.JSX.Element {
    const latest = project.plans?.at(-1);
    const [research, setResearch] = useState(latest?.research ?? '');
    const [outline, setOutline] = useState(latest?.outline ?? '');
    const [basePlan, setBasePlan] = useState(latest?.id ?? null);
    const [edited, setEdited] = useState(false);
    useEffect(() => {
        if (!edited) {
            setResearch(latest?.research ?? ''); setOutline(latest?.outline ?? ''); setBasePlan(latest?.id ?? null);
        }
    }, [latest?.id, edited]);
    const steps = ['topicStage', 'researchStage', 'outlineStage', 'draftStage', ...(isXFormat(project.format) ? ['xPostsStage'] as const : []), ...(isVideoFormat(project.format) ? ['storyboardStage'] as const : []), 'reviewStage', 'exportStage'] as const;
    const current = steps.findIndex(step => step === stage(project));
    return <section className="card">
        {!compact && <h3>{t('workflow')}</h3>}
        {!compact && <ol className="workflow-steps" aria-label={t('workflow')}>{steps.map((step, index) => <li key={step} aria-current={index === current ? 'step' : undefined} data-done={index < current}>{index < current ? '✓ ' : `${index + 1}. `}{t(step)}</li>)}</ol>}
        <details open={!latest?.outline}>
            <summary>{t('researchStage')} · {t('outlineStage')} · v{project.plans?.length ?? 0}</summary>
            <p className="muted">{t('researchHelp')}</p>
            <TextField label={t('researchNotes')} field="research" disabled={busy} maxLength={20000} value={research} onChange={v => { setResearch(v); setEdited(true); dirty(true); }}/>
            <TextField label={t('outline')} field="outline" disabled={busy} maxLength={10000} value={outline} onChange={v => { setOutline(v); setEdited(true); dirty(true); }}/>
            <button disabled={busy || !edited || !research.trim()} onClick={() => void mutate('project.plan', { identityId: project.identityId, id: project.id, basePlan, research, outline }).then(result => {
                if (result) { setEdited(false); dirty(false); }
            })}>{t('savePlan')}</button>
        </details>
        {!!project.plans?.length && <details><summary>{t('planHistory')} · {project.plans.length}</summary>{[...project.plans].reverse().map((plan, index) => <details key={plan.id}><summary>v{project.plans!.length - index} · {new Date(plan.created).toLocaleString()}</summary><pre>{plan.research}</pre><pre>{plan.outline}</pre></details>)}</details>}
        {!compact && <Review key={`${latest?.id}-${project.revisions.at(-1)?.id}-${project.storyboards?.at(-1)?.id}-${project.layouts?.at(-1)?.id}`} project={project} t={t} busy={busy || unsaved || edited} mutate={mutate}/>}
    </section>;
}

export function Review({ project, t, busy, mutate }: { project: Project; t: Translate; busy: boolean; mutate: Mutate }): React.JSX.Element {
    const [checks, setChecks] = useState({ facts: false, sources: false, voice: false });
    const [note, setNote] = useState('');
    if (reviewed(project)) return <p role="status">{t('reviewed')}</p>;
    if (!project.plans?.at(-1)?.outline) return <p className="muted">{t('PLAN_REQUIRED')}</p>;
    if (!project.revisions.length) return <p className="muted">{t('noDraft')}</p>;
    if (isVideoFormat(project.format) && !storyboardComplete(project)) return <p className="muted">{t('STORYBOARD_REQUIRED')}</p>;
    if (isXFormat(project.format) && !xReady(project)) return <p className="muted">{t('X_POSTS_INVALID')}</p>;
    if (project.layouts?.length && !layoutCurrent(project)) return <p className="muted">{t('LAYOUT_CONFLICT')}</p>;
    return <details open><summary>{t('reviewTitle')}</summary><p className="muted">{t('reviewHelp')}</p>
        {(['facts', 'sources', 'voice'] as const).map(key => <label className="check" key={key}><input type="checkbox" disabled={busy} checked={checks[key]} onChange={e => setChecks({ ...checks, [key]: e.target.checked })}/>{t(({ facts: 'checkFacts', sources: 'checkSources', voice: 'checkVoice' } as const)[key])}</label>)}
        <label className="field">{t('reviewNote')}<textarea disabled={busy} maxLength={5000} value={note} onChange={e => setNote(e.target.value)}/></label>
        <button disabled={busy || !Object.values(checks).every(Boolean)} onClick={() => void mutate('project.review', { identityId: project.identityId, id: project.id, basePlan: project.plans?.at(-1)?.id, baseRevision: project.revisions.at(-1)?.id, baseStoryboard: project.storyboards?.at(-1)?.id ?? null, baseLayout:project.layouts?.at(-1)?.id??null, checks, note })}>{t('approveRevision')}</button>
    </details>;
}

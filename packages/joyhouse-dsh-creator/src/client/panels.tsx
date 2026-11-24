import { isXFormat } from '../contracts.ts';
import { TextField } from './text-field.tsx';
import { useEffect, useRef, useState } from 'react';
import type { ClientApi } from './api.ts';
import { ProfileAssistant } from './profile-assistant.tsx';
import type { Profile, Identity, Project, Reference, Job, JobKind, ModelOption, RequestData } from '../contracts.ts';
import type { Translate, Key } from './locales.ts';
import { reviewed } from '../workflow.ts';
export type Mutate = (method: string, data: RequestData) => Promise<{
    id: string;
} | null>;
const blank: Profile = { name: '', positioning: '', audience: '', tone: '', boundaries: '', platform: '小红书', style: '' };
export function ProfileForm({ identity, t, busy, mutate, dirty, done, cancel, api, models, refreshModels }: {
    identity: Identity | null;
    api: ClientApi;
    models: ModelOption[];
    refreshModels: () => void;
    t: Translate;
    busy: boolean;
    mutate: Mutate;
    dirty: () => void;
    done: (id: string) => void;
    cancel: () => void;
}): React.JSX.Element {
    const [value, setValue] = useState<Profile>(identity ?? blank), [baseRevision] = useState(identity?.revision ?? 0);
    function update(key: keyof Profile, text: string): void { setValue({ ...value, [key]: text }); dirty(); }
    return <form className="compact" onSubmit={e => { e.preventDefault(); void mutate('identity.save', { id: identity?.id, profile: value, baseRevision }).then(r => { if (r)
        done(r.id); }); }}><h2>{t(identity ? 'editProfile' : 'newIdentity')}</h2>
    <ProfileAssistant value={value} t={t} api={api} models={models} busy={busy} refreshModels={refreshModels} update={update} dirty={dirty}/>
    {(['name', 'platform', 'positioning', 'audience', 'tone', 'boundaries', 'style'] as const).map(key => <label className="field" key={key}>{t(key)}{key === 'name' || key === 'platform' ? <input disabled={busy} required maxLength={80} value={value[key]} onChange={e => update(key, e.target.value)}/> : <textarea disabled={busy} maxLength={key === 'style' ? 20000 : 2000} value={value[key]} onChange={e => update(key, e.target.value)}/>}</label>)}
    <div className="actions"><button className="primary" disabled={busy}>{t('save')}</button><button type="button" onClick={cancel}>{t('cancel')}</button></div></form>;
}
export function ReferenceForm({ t, identityId, busy, mutate, dirty, clean, onError }: {
    t: Translate;
    identityId: string;
    busy: boolean;
    mutate: Mutate;
    dirty: () => void;
    clean: () => void;
    onError: (message: string) => void;
}): React.JSX.Element {
    const [value, setValue] = useState({ title: '', url: '', content: '', ownership: 'reference' });
    const revision=useRef(0), alive=useRef(true), [importing,setImporting]=useState(false);
    useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
    function update(key: keyof typeof value, text: string): void { revision.current++; setValue({ ...value, [key]: text }); dirty(); }
    return <form className="card" onSubmit={e => { e.preventDefault(); if(importing||busy)return; void mutate('reference.add', { identityId, ...value }).then(r => { if (r) {
        revision.current++; setValue({ title: '', url: '', content: '', ownership: 'reference' });
        clean();
    } }); }}><h3>{t('addReference')}</h3>
 <label className="field">{t('referenceTitle')}<input disabled={busy} required maxLength={200} value={value.title} onChange={e => update('title', e.target.value)}/></label>
 <label className="field">{t('url')}<input disabled={busy} type="url" maxLength={2000} value={value.url} onChange={e => update('url', e.target.value)}/></label>
 <label className="field">{t('ownership')}<select disabled={busy} value={value.ownership} onChange={e => update('ownership', e.target.value)}><option value="reference">{t('other')}</option><option value="own">{t('own')}</option></select></label>
 <label className="field">{t('sourceText')}<textarea disabled={busy} required maxLength={20000} value={value.content} onChange={e => update('content', e.target.value)}/></label>
 <label className="field">{t('importText')}<input disabled={busy || importing} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file)
                return;
            if (file.size > 100000 || !(/\.(txt|md|markdown)$/i.test(file.name))) {
                onError(t('limitFile'));
                return;
            }
            const base=revision.current;setImporting(true);
            void file.text().then(content => { if(!alive.current)return; if(revision.current!==base){onError(t('refImportChanged'));return;} if (content.length > 20000) {
                onError(t('INVALID_INPUT'));
                return;
            } revision.current++;setValue(old => ({ ...old, title: old.title || file.name.slice(0, 200), content })); dirty(); }).catch(() => {if(alive.current)onError(t('networkError'));}).finally(()=>{if(alive.current)setImporting(false);});
        }}/></label><button className="primary" disabled={busy || importing}>{t('addReference')}</button><p className="muted">{t('sourceHint')}</p></form>;
}
export function TopicForm({ t, identityId, busy, mutate, dirty, clean }: {
    t: Translate;
    identityId: string;
    busy: boolean;
    mutate: Mutate;
    dirty: () => void;
    clean: () => void;
}): React.JSX.Element {
    const [title, setTitle] = useState(''), [brief, setBrief] = useState('');
    return <form className="card" onSubmit={e => { e.preventDefault(); void mutate('topic.add', { identityId, title, brief }).then(r => { if (r) {
        setTitle('');
        setBrief('');
        clean();
    } }); }}><h3>{t('addTopic')}</h3><label className="field">{t('topicTitle')}<input disabled={busy} required maxLength={200} value={title} onChange={e => { setTitle(e.target.value); dirty(); }}/></label><label className="field">{t('topicBrief')}<textarea disabled={busy} maxLength={5000} value={brief} onChange={e => { setBrief(e.target.value); dirty(); }}/></label><button className="primary" disabled={busy}>{t('save')}</button></form>;
}
export function GenerationPanel({ t, kind, identityId, project, referenceIds, models, busy, running, mutate, reload, started, chapterId = '', onChapterChange }: {
    t: Translate;
    kind: JobKind;
    identityId: string;
    project: Project | null;
    referenceIds: string[];
    models: ModelOption[];
    busy: boolean;
    running: boolean;
    mutate: Mutate;
    reload: () => void;
    started: () => void;
    chapterId?:string; onChapterChange?:(id:string)=>void;
}): React.JSX.Element {
    const [selection, setSelection] = useState(''), [brief, setBrief] = useState(''), [consent, setConsent] = useState(false);

    useEffect(()=>setConsent(false),[chapterId,project?.storyboards?.at(-1)?.id,project?.layouts?.at(-1)?.id,project?.revisions.at(-1)?.id,project?.plans?.at(-1)?.id]);
    const chapterMode = kind==='storyboard' && project?.format==='youtube-video';
    const chapterReady = !chapterMode || !!project?.storyboards?.at(-1)?.chapters?.some(c=>c.id===chapterId);
    const model = models.find(m => JSON.stringify([m.provider, m.model]) === selection);
    return <section className="card"><h3>{t(kind === 'style' ? 'analyze' : kind === 'topics' ? 'suggestTopics' : kind === 'layout' ? (isXFormat(project?.format) ? 'xGenerate' : 'generateLayout') : kind === 'storyboard' ? 'generateStoryboard' : 'generateDraft')}</h3><p className="muted">{project ? `${t('snapshot')} v${project.profile.revision} · ${project.references.length} ${t('referenceCount')}` : `${t('selected')} ${referenceIds.length}`}</p>
 {chapterMode && <label className="field">{t('chapterSelect')}<select disabled={busy} value={chapterId} onChange={e=>{onChapterChange?.(e.target.value);setConsent(false);}}><option value="">{t('chapterSaveFirst')}</option>{project?.storyboards?.at(-1)?.chapters?.map((c,i)=><option key={c.id} value={c.id}>{i+1}. {c.title} · {c.targetSeconds}s</option>)}</select></label>}<label className="field">{t('model')}<select disabled={busy} value={selection} onChange={e => { setSelection(e.target.value); setConsent(false); }}><option value="">{t('model')}</option>{models.map(m => <option key={JSON.stringify([m.provider, m.model])} value={JSON.stringify([m.provider, m.model])}>{m.providerName} / {m.name}</option>)}</select></label>
 {!models.length && <p className="muted">{t('noModel')} <button onClick={reload}>{t('refresh')}</button></p>}
 <label className="field">{t('brief')}<textarea disabled={busy} maxLength={5000} value={brief} onChange={e => setBrief(e.target.value)}/></label>
 <label className="check"><input disabled={busy} type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t('consent')}</span></label>
 <button className="primary" disabled={busy || running || !model || !consent || !chapterReady || (kind === 'style' && !referenceIds.length) || ((kind === 'draft' || kind === 'storyboard' || kind === 'layout') && !project?.plans?.at(-1)?.outline) || ((kind === 'storyboard' || kind === 'layout') && !project?.revisions.length)} onClick={() => { if (!model)
        return; void mutate('job.start', { identityId, kind, ...(chapterMode?{chapterId}:{}), projectId: project?.id, referenceIds, brief, provider: model.provider, model: model.model, consent }).then(r => { if (r) {
        setConsent(false);
        started();
    } }); }}>{t(running ? 'generating' : 'generate')}</button>
 </section>;
}
export function JobCard({ job, t, busy, onAdopt, onCancel, xPosts = false }: {
    xPosts?: boolean;
    job: Job;
    t: Translate;
    busy: boolean;
    onAdopt: () => void;
    onCancel: () => void;
}): React.JSX.Element {
    return <section className="card"><div className="source-head"><h3>{t(job.kind === 'style' ? 'analyze' : job.kind === 'topics' ? 'suggestTopics' : job.kind === 'layout' ? (xPosts ? 'xGenerate' : 'generateLayout') : job.kind === 'storyboard' ? 'generateStoryboard' : 'generateDraft')}</h3><span className="tag">{t(job.adopted ? 'adopted' : job.status)}</span></div><small>{new Date(job.created).toLocaleString()} · {job.provider} / {job.model}</small>
 {job.result && <pre>{job.result}</pre>}{job.error && <p className="error">{t(job.error as Key) || t('MODEL_FAILED')}</p>}
 <div className="actions">{job.status === 'running' && <button disabled={busy} onClick={onCancel}>{t('cancelJob')}</button>}{job.status === 'completed' && !job.adopted && job.kind !== 'topics' && <button disabled={busy} onClick={onAdopt}>{t(job.kind === 'style' ? 'adoptStyle' : job.kind === 'layout' ? (xPosts ? 'xSave' : 'saveLayout') : job.kind === 'storyboard' ? 'adoptStoryboard' : 'adoptDraft')}</button>}</div>
 {job.kind === 'topics' && job.result && <p className="muted">{t('takeTopic')}</p>}<details><summary>{t('jobInput')}</summary><pre>{job.prompt}</pre></details></section>;
}
export function ProjectEditor({ project, t, busy, exportBlocked, mutate, dirty, clean, onExport, focused = false }: {
    project: Project;
    exportBlocked: boolean;
    focused?: boolean;
    t: Translate;
    busy: boolean;
    mutate: Mutate;
    dirty: () => void;
    clean: () => void;
    onExport: () => void;
}): React.JSX.Element {
    const [content, setContent] = useState(project.revisions.at(-1)?.content ?? ''), [history, setHistory] = useState('');
    const edited = useRef(false), base = useRef(project.revisions.at(-1)?.id ?? null);
    useEffect(() => { if (!edited.current) {
        setContent(project.revisions.at(-1)?.content ?? '');
        base.current = project.revisions.at(-1)?.id ?? null;
    } }, [project.revisions.at(-1)?.id]);
    return <section>{!focused && <><h2>{project.title}</h2><p className="muted">{t('snapshot')} v{project.profile.revision} · {project.references.length} {t('referenceCount')}</p><p className="muted">{t('frozen')}</p></>}
 <TextField label={t('write')} field="draft" disabled={busy} className="editor" maxLength={60000} value={content} placeholder={t('noDraft')} onChange={v => { setContent(v); edited.current = true; dirty(); }}/>
 <div className="actions"><button className="primary" disabled={busy || !content.trim()} onClick={() => void mutate('project.save', { identityId: project.identityId, id: project.id, content, baseRevision: base.current }).then(r => { if (r) {
        edited.current = false;
        clean();
    } })}>{t('saveDraft')}</button>{!focused && <button disabled={busy || exportBlocked || edited.current || !reviewed(project)} onClick={onExport}>{t('export')}</button>}</div>
 {project.revisions.length > 0 && <details><summary>{t('history')} · {project.revisions.length}</summary><select disabled={busy} aria-label={t('history')} value={history} onChange={e => setHistory(e.target.value)}><option value="">{t('history')}</option>{[...project.revisions].reverse().map((r, index) => <option key={r.id} value={r.id}>v{project.revisions.length - index} · {new Date(r.created).toLocaleString()}</option>)}</select><button disabled={busy || !history} onClick={() => { const r = project.revisions.find(r => r.id === history); if (r) {
        setContent(r.content);
        base.current = project.revisions.at(-1)?.id ?? null;
        edited.current = true;
        dirty();
    } }}>{t('restore')}</button></details>}
 <details><summary>{t('references')}</summary>{project.references.map(r => <Source key={r.id} reference={r} t={t}/>)}</details></section>;
}
export function Source({ reference: r, t }: {
    reference: Reference;
    t: Translate;
}): React.JSX.Element { return <details><summary>{r.title} · {t(r.ownership === 'own' ? 'own' : 'other')}</summary>{r.url && <p className="muted">{r.url}</p>}<pre>{r.content}</pre></details>; }

import { videoPolicy } from '../series.ts';
import { TextField } from './text-field.tsx';
import { VIDEO_TEMPLATES, applyVideoTemplate } from '../video-templates.ts';
import { useEffect, useState } from 'react';
import type { Project, Shot, Storyboard } from '../contracts.ts';
import { VIDEO_STYLES, storyboardCurrent } from '../storyboard.ts';
import { reviewed } from '../workflow.ts';
import type { Translate } from './locales.ts';
import type { Mutate } from './panels.tsx';

const blank: Storyboard = { aspectRatio: '9:16', fps: 30, style: 'news-explainer', continuity: '', musicDirection: '', shots: [] };

export function StoryboardEditor({ project, t, busy, unsaved, mutate, dirty, onExport, renderMedia, selectedChapter = '', onChapterChange, mode = 'edit' }: {
    project: Project; t: Translate; busy: boolean; unsaved: boolean; mutate: Mutate;
    selectedChapter?:string; onChapterChange?:(id:string)=>void; mode?: 'edit' | 'media';
    renderMedia?: (id: string, placement?: 'prompt' | 'assets') => React.ReactNode;
    dirty: (value: boolean) => void; onExport: (kind: 'json' | 'srt') => void;
}): React.JSX.Element {
    const long = project.format === 'youtube-video';
    const policy=videoPolicy(project);
    const initial: Storyboard = long ? {...blank,aspectRatio:'16:9',chapters:[{id:'chapter-1',title:t('chapterIntro'),script:'',targetSeconds:60},{id:'chapter-2',title:t('chapterEvidence'),script:'',targetSeconds:420},{id:'chapter-3',title:t('chapterConclusion'),script:'',targetSeconds:420}],publication:{title:project.title.slice(0,100),description:'',tags:'',thumbnailText:project.title.slice(0,120)}} : blank;
    const latest = project.storyboards?.at(-1), draftId = project.revisions.at(-1)?.id ?? null, planId = project.plans?.at(-1)?.id ?? null;
    const [value, setValue] = useState<Storyboard>(latest ?? initial), [edited, setEdited] = useState(false);
    const [base, setBase] = useState({ baseRevision: draftId, basePlan: planId, baseStoryboard: latest?.id ?? null });
    const [history, setHistory] = useState(''), [selectedShot, setSelectedShot] = useState(latest?.shots[0]?.id ?? '');
    const [localChapter,setLocalChapter] = useState(latest?.chapters?.[0]?.id ?? 'chapter-1');
    const chapterId=selectedChapter || localChapter;
    const setChapterId=(id:string)=>{setLocalChapter(id);onChapterChange?.(id);};
    const chapter = value.chapters?.find(c=>c.id===chapterId) ?? value.chapters?.[0];
    useEffect(()=>{if(chapter && selectedChapter!==chapter.id)onChapterChange?.(chapter.id);},[chapter?.id,selectedChapter]);
    const visibleShots = long ? value.shots.filter(s=>s.chapterId===chapter?.id) : value.shots;
    const activeShot = visibleShots.some(s=>s.id===selectedShot) ? selectedShot : visibleShots[0]?.id;
    function chapterChange(fields: Partial<import('../contracts.ts').Chapter>) { update({...value,chapters:value.chapters!.map(c=>c.id===chapter?.id?{...c,...fields}:c)}); }
    useEffect(() => {
        if (!edited) { setValue(latest ?? initial); setBase({ baseRevision: draftId, basePlan: planId, baseStoryboard: latest?.id ?? null }); }
    }, [latest?.id, draftId, planId, edited]);
    function update(next: Storyboard): void { setValue(next); setEdited(true); dirty(true); }
    function shotChange(id: string, fields: Partial<Shot>): void { update({ ...value, shots: value.shots.map(s => s.id === id ? { ...s, ...fields } : s) }); }
    function move(index: number, direction: number): void {
        const shots = [...value.shots], next = index + direction;
        if (!shots[index] || !shots[next] || long && shots[index]!.chapterId !== shots[next]!.chapterId) return;
        [shots[index], shots[next]] = [shots[next]!, shots[index]!]; update({ ...value, shots });
    }
    const duration = value.shots.reduce((total, s) => total + s.durationSeconds, 0);
    const valid = (long || value.shots.length > 0) && duration <= (policy?.max ?? (long ? 1800 : 600)) && (!long || !!value.chapters?.length && value.chapters.every(c=>c.title.trim() && Number.isInteger(c.targetSeconds) && c.targetSeconds>=10 && c.targetSeconds<=600) && value.chapters.reduce((n,c)=>n+c.targetSeconds,0)<=1800) && (!long || !value.publication || !!value.publication.title.trim()) && value.shots.every(s => Number.isInteger(s.durationSeconds) && s.durationSeconds >= 1 && s.durationSeconds <= 60 && s.title.trim() && s.visual.trim() && s.prompt.trim());
    return <section className="card storyboard" aria-label={t('storyboardTitle')}>{policy&&<p role="status">{t(project.videoPlatform!)} · {t('seriesDurationTarget')} {policy.min}—{policy.max} s · {duration} s {duration>policy.max?t('seriesDurationLong'):duration<policy.min?t('seriesDurationShort'):''}</p>}
        <div className="source-head"><h2>{t('storyboardTitle')}</h2><span className="tag">v{project.storyboards?.length ?? 0} · {value.shots.length} {t('shots')} · {duration} s</span></div>
        <p className="muted">{t(mode === 'media' ? 'shotProductionHelp' : 'focusedStoryboardHelp')}</p>
        {latest && !storyboardCurrent(project) && <p role="status" className="notice">{t('STORYBOARD_REQUIRED')}</p>}
        <details className="board-settings" hidden={mode === 'media'}><summary>{t('boardSettings')} · {value.aspectRatio} · {value.template ? t(VIDEO_TEMPLATES.find(x => x.id === value.template?.id)?.name ?? 'chooseTemplate') : t('chooseTemplate')}</summary><section className="video-templates" aria-label={t('videoTemplates')}><h3>{t('videoTemplates')}</h3><p className="muted">{t('videoTemplatesHelp')}</p><div className="template-grid">{VIDEO_TEMPLATES.map(preset => <article className="template-card" key={preset.id} data-selected={value.template?.id === preset.id && value.template.version === preset.version}><div className="template-sample" style={{ background: preset.background, color: preset.foreground }}><strong>{t(preset.name)}</strong><span style={{ background: preset.accent }}/><small style={{ background: preset.captionBackground, color: preset.captionForeground }}>{t('templateCaptionPreview')}</small></div><p>{t(preset.description)}</p><small>FFmpeg · AI · v{preset.version}</small><button disabled={busy} aria-pressed={value.template?.id === preset.id && value.template.version === preset.version} onClick={() => update(applyVideoTemplate(value, preset))}>{t('applyTemplate')} · {t(preset.name)}</button></article>)}</div></section>
        <div className="storyboard-settings">
            <label className="field">{t('aspectRatio')}<select disabled={busy} value={value.aspectRatio} onChange={e => update({ ...value, aspectRatio: e.target.value as Storyboard['aspectRatio'] })}>{(long ? ['16:9'] : ['9:16', '16:9', '1:1']).map(r => <option key={r}>{r}</option>)}</select></label>
            <label className="field">{t('frameRate')}<select disabled={busy} value={value.fps} onChange={e => update({ ...value, fps: Number(e.target.value) as Storyboard['fps'] })}>{[24, 25, 30, 60].map(n => <option key={n}>{n}</option>)}</select></label>
            <label className="field">{t('videoStyle')}<select disabled={busy} value={value.style} onChange={e => update({ ...value, style: e.target.value as Storyboard['style'] })}>{VIDEO_STYLES.map(style => <option key={style} value={style}>{t(style)}</option>)}</select></label>
        </div>
        <TextField label={t('continuity')} field="continuity" disabled={busy} maxLength={2000} value={value.continuity} onChange={v => update({ ...value, continuity: v })}/>
        <TextField label={t('musicDirection')} field="musicDirection" disabled={busy} maxLength={1000} value={value.musicDirection} onChange={v => update({ ...value, musicDirection: v })}/>
        <p className="muted">{t('stylePlanOnly')}</p></details>{long && <section className="chapter-editor"><p className="notice">{t('longVideoHelp')}</p><div className="shot-strip">{value.chapters?.map((c,i)=><button key={c.id} disabled={busy} aria-pressed={chapter?.id===c.id} onClick={()=>setChapterId(c.id)}>{i+1}. {c.title} · {value.shots.filter(s=>s.chapterId===c.id).reduce((n,s)=>n+s.durationSeconds,0)}s</button>)}</div>{chapter && <div key={chapter.id} hidden={mode==='media'}><TextField singleLine field="title" label={t('chapterTitle')} maxLength={120} disabled={busy} value={chapter.title} onChange={v=>chapterChange({title:v})}/><label className="field">{t('chapterSeconds')}<input type="number" min={10} max={600} value={chapter.targetSeconds} disabled={busy} onChange={e=>chapterChange({targetSeconds:Number(e.target.value)})}/></label><TextField context={JSON.stringify({chapter:chapter.title,targetSeconds:chapter.targetSeconds,outline:project.plans?.at(-1)?.outline.slice(0,1200)})} field="chapterScript" label={t('chapterScript')} maxLength={8000} disabled={busy} value={chapter.script} onChange={v=>chapterChange({script:v})}/><div className="actions"><button disabled={busy || (value.chapters?.length??0)>=20} onClick={()=>{const id=crypto.randomUUID();update({...value,chapters:[...value.chapters!,{id,title:t('newChapter'),script:'',targetSeconds:60}]});setChapterId(id);}}>{t('addChapter')}</button><button disabled={busy || value.chapters!.length<=1 || visibleShots.length>0} onClick={()=>update({...value,chapters:value.chapters!.filter(c=>c.id!==chapter.id)})}>{t('removeEmptyChapter')}</button>{[-1,1].map(direction=><button key={direction} disabled={busy || !value.chapters?.[value.chapters.findIndex(c=>c.id===chapter.id)+direction]} onClick={()=>{const chapters=[...value.chapters!],i=chapters.findIndex(c=>c.id===chapter.id);[chapters[i],chapters[i+direction]]=[chapters[i+direction]!,chapters[i]!];update({...value,chapters,shots:chapters.flatMap(c=>value.shots.filter(s=>s.chapterId===c.id))});}}>{direction<0?t('chapterUp'):t('chapterDown')}</button>)}</div></div>}<p className="muted">{t('chapterSaveHelp')}</p></section>}<div className="shot-strip" role="group" aria-label={t('chooseShot')}>{visibleShots.map((s, i) => <button key={s.id} disabled={busy} aria-pressed={activeShot === s.id} onClick={() => setSelectedShot(s.id)}>{i + 1}. {s.title || t('shot')}</button>)}</div>
        {value.shots.map((shot, index) => <section className="shot-card" key={shot.id} data-shot-id={shot.id} hidden={activeShot !== shot.id}>
            <div className="source-head"><strong>{t('shot')} {index + 1}</strong><div className="actions">
                <button disabled={busy || index === 0 || long && value.shots[index-1]?.chapterId!==shot.chapterId} onClick={() => move(index, -1)} aria-label={`${t('moveUp')} ${index + 1}`}>↑</button>
                <button disabled={busy || index === value.shots.length - 1 || long && value.shots[index+1]?.chapterId!==shot.chapterId} onClick={() => move(index, 1)} aria-label={`${t('moveDown')} ${index + 1}`}>↓</button>
                <button disabled={busy} onClick={() => { if (confirm(t('removeShotConfirm'))) update({ ...value, shots: value.shots.filter(s => s.id !== shot.id) }); }}>{t('remove')}</button>
            </div></div>
            <div className="storyboard-settings">
                <TextField singleLine label={t('shotTitle')} field="title" disabled={busy} visible={activeShot === shot.id} maxLength={120} value={shot.title} onChange={v => shotChange(shot.id, { title: v })}/>
                <label className="field">{t('shotDuration')}<input disabled={busy} type="number" min={1} max={60} step={1} value={shot.durationSeconds} onChange={e => shotChange(shot.id, { durationSeconds: Number(e.target.value) })}/></label>
            </div>
            {(['narration', 'visual', 'subtitle', 'prompt'] as const).map(field => <div key={field} hidden={mode === 'media' && (field === 'visual' || field === 'subtitle')}><TextField label={t(({ narration: 'narration', visual: 'visualIntent', subtitle: 'shotSubtitle', prompt: 'shotPrompt' } as const)[field])} field={field} disabled={busy} visible={activeShot === shot.id} maxLength={{ narration: 1500, visual: 2000, subtitle: 600, prompt: 3000 }[field]} value={shot[field]} onChange={v => shotChange(shot.id, { [field]: v })}/>{field === 'prompt' && mode === 'media' && renderMedia?.(shot.id, 'prompt')}</div>)}
            <details><summary>{t('shotSources')}</summary>{project.references.map(r => <label className="check" key={r.id}><input disabled={busy} type="checkbox" checked={shot.sourceIds.includes(r.id)} onChange={e => shotChange(shot.id, { sourceIds: e.target.checked ? [...shot.sourceIds, r.id] : shot.sourceIds.filter(id => id !== r.id) })}/>{r.title}</label>)}</details>
            <div hidden={mode !== 'media'}>{renderMedia?.(shot.id)}</div>
        </section>)}
        {long && value.publication && <details hidden={mode==='media'}><summary>{t('publicationSettings')}</summary><p className="muted">{t('publicationHelp')}</p>{(['title','description','tags','thumbnailText'] as const).map(field=><TextField key={field} field={field==='thumbnailText'?'title':field} singleLine={field!=='description'} label={{title:t('videoTitle'),description:t('videoDescription'),tags:t('videoTags'),thumbnailText:t('thumbnailText')}[field]} value={value.publication![field]} maxLength={{title:100,description:5000,tags:500,thumbnailText:120}[field]} disabled={busy} onChange={v=>update({...value,publication:{...value.publication!,[field]:v}})}/>)}</details>}
        <div className="actions">
            <button disabled={busy || value.shots.length >= (long ? 180 : 30)} onClick={() => { const id = crypto.randomUUID(); update({ ...value, shots: [...value.shots, { ...(long?{chapterId:chapter!.id}:{}), id, title: '', durationSeconds: long?30:8, narration: '', visual: '', subtitle: '', prompt: '', sourceIds: [] }].sort((a,b)=>long?value.chapters!.findIndex(c=>c.id===a.chapterId)-value.chapters!.findIndex(c=>c.id===b.chapterId):0) }); setSelectedShot(id); }}>{t('addShot')}</button>
            <button className="primary" disabled={busy || !valid || !draftId || !project.plans?.at(-1)?.outline || (!edited && storyboardCurrent(project))} onClick={() => void mutate('project.storyboard', { identityId: project.identityId, id: project.id, ...base, storyboard: value }).then(r => { if (r) { setEdited(false); dirty(false); } })}>{t('saveStoryboard')}</button>
            <button hidden disabled={busy || unsaved || edited || !reviewed(project)} onClick={() => onExport('json')}>{t('exportProduction')}</button>
            <button hidden disabled={busy || unsaved || edited || !reviewed(project)} onClick={() => onExport('srt')}>{t('exportSubtitles')}</button>
        </div>
        {(!draftId || !project.plans?.at(-1)?.outline) && <p className="muted">{t('storyboardPrerequisites')}</p>}
        <p hidden={mode === 'media'} className="muted">{t('subtitleEstimate')}</p>
        {!!project.storyboards?.length && <details><summary>{t('storyboardHistory')}</summary>
            <select aria-label={t('storyboardHistory')} value={history} onChange={e => setHistory(e.target.value)}><option value="">{t('history')}</option>{[...project.storyboards].reverse().map((b, i) => <option key={b.id} value={b.id}>v{project.storyboards!.length - i} · {new Date(b.created).toLocaleString()}</option>)}</select>
            <button disabled={busy || !history} onClick={() => { const b = project.storyboards?.find(b => b.id === history); if (b && (!edited || confirm(t('unsaved')))) update(b); }}>{t('restore')}</button>
        </details>}
    </section>;
}

import { TextField } from './text-field.tsx';
import { useEffect, useState } from 'react';
import type { Project } from '../contracts.ts';
import {layoutCurrent} from '../layout.ts';
import type { Layout } from '../layout.ts';
import type { Mutate } from './panels.tsx';
import type { Translate } from './locales.ts';
export function LayoutEditor({ project, mutate, dirty, busy, t }: {
    project: Project;
    mutate: Mutate;
    dirty: (v: boolean) => void;
    busy: boolean;
    t: Translate;
}): React.JSX.Element {
    const latest = project.layouts?.at(-1), [value, setValue] = useState<Layout>(latest ?? { theme: 'editorial', pages: [{ id: 'page-1', title: project.title, body: project.revisions.at(-1)?.content.slice(0, project.format === 'article' ? 8000 : 500) ?? '', imagePrompt: '', sourceIds: [] }] }), [edited, setEdited] = useState(false);
    const [base,setBase]=useState({baseRevision:project.revisions.at(-1)?.id,basePlan:project.plans?.at(-1)?.id,baseLayout:latest?.id??null});
    const [history,setHistory]=useState('');
    useEffect(() => { if (!edited) { setBase({baseRevision:project.revisions.at(-1)?.id,basePlan:project.plans?.at(-1)?.id,baseLayout:latest?.id??null});
        setValue(latest ?? { theme: 'editorial', pages: [{ id: 'page-1', title: project.title, body: project.revisions.at(-1)?.content.slice(0, project.format === 'article' ? 8000 : 500) ?? '', imagePrompt: '', sourceIds: [] }] }); } }, [latest?.id, project.revisions.at(-1)?.id, project.plans?.at(-1)?.id, edited]);
    const change = (v: Layout) => { setValue(v); setEdited(true); dirty(true); };
    return <section className="card"><h3>{t('layoutTitle')} · v{project.layouts?.length ?? 0}</h3><p className="muted">{t('layoutHelp')}</p><fieldset disabled={busy}><label className="field">{t('visualTheme')}<select value={value.theme} onChange={e => change({ ...value, theme: e.target.value as Layout['theme'] })}>{(['editorial', 'dark', 'warm'] as const).map(x => <option key={x} value={x}>{t(x)}</option>)}</select></label>{value.pages.map((page, i) => <details key={page.id} open><summary>{i + 1}. {page.title}</summary>{(['title', 'body', 'imagePrompt'] as const).map(field => <TextField key={field} label={t(field === 'title' ? 'pageTitle' : field === 'body' ? 'pageBody' : 'imagePrompt')} field={field === 'body' ? 'pageBody' : field} disabled={busy} value={page[field]} maxLength={field === 'title' ? 120 : field === 'body' ? (project.format === 'article' ? 8000 : 500) : 3000} onChange={v => change({ ...value, pages: value.pages.map((p, n) => n === i ? { ...p, [field]: v } : p) })}/>)}<label className="field">{t('sourceIds')}<select multiple value={page.sourceIds} onChange={e => change({ ...value, pages: value.pages.map((p, n) => n === i ? { ...p, sourceIds: Array.from(e.target.selectedOptions, o => o.value) } : p) })}>{project.references.map(r => <option value={r.id} key={r.id}>{r.title}</option>)}</select></label><div className="actions"><button disabled={!i} onClick={() => { const pages = [...value.pages]; [pages[i - 1], pages[i]] = [pages[i]!, pages[i - 1]!]; change({ ...value, pages }); }}>↑</button><button disabled={value.pages.length === 1} onClick={() => change({ ...value, pages: value.pages.filter((_, n) => n !== i) })}>{t('remove')}</button></div></details>)}<div className="actions"><button disabled={value.pages.length >= 20} onClick={() => change({ ...value, pages: [...value.pages, { id: `page-${crypto.randomUUID()}`, title: '', body: '', imagePrompt: '', sourceIds: [] }] })}>{t('addPage')}</button><button disabled={!edited && layoutCurrent(project) || !project.revisions.length || !project.plans?.at(-1)?.outline} onClick={() => void mutate('project.layout', { identityId: project.identityId, id: project.id, ...base, layout: value }).then(r => { if (r) {
        setEdited(false);
        dirty(false);
    } })}>{t('saveLayout')}</button></div></fieldset>{!!project.layouts?.length&&<details><summary>{t('history')}</summary><select aria-label={t('history')} value={history} onChange={e=>setHistory(e.target.value)}><option value="">{t('history')}</option>{[...project.layouts].reverse().map((l,i)=><option key={l.id} value={l.id}>v{project.layouts!.length-i} · {new Date(l.created).toLocaleString()}</option>)}</select><button disabled={busy||!history} onClick={()=>{const l=project.layouts?.find(l=>l.id===history);if(l&&(!edited||confirm(t('unsaved'))))change(l);}}>{t('restore')}</button></details>}</section>;
}

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ModelOption, Project } from '../contracts.ts';
import type { EditField, EditSuggestion } from '../edit-assist.ts';
import { contentKey } from '../media-types.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
interface EditContextValue { api: ClientApi; project: Project; models: ModelOption[]; t: Translate; selection: string; select: (value: string) => void; activity: string; refreshModels: () => void }
const Editing = createContext<EditContextValue | null>(null);
export function EditingProvider({ children, api, project, models, t, activity, refreshModels }: Omit<EditContextValue, 'selection' | 'select'> & { children: ReactNode }): React.JSX.Element {
    const [selection, select] = useState('');
    return <Editing.Provider value={{ api, project, models, t, activity, refreshModels, selection, select }}>{children}</Editing.Provider>;
}
export function TextField({ label, field, value, onChange, maxLength, disabled = false, className = '', placeholder = '', visible = true, singleLine = false, context = '' }: {
    context?: string; singleLine?: boolean; label: string; field: EditField; value: string; onChange: (value: string) => void; maxLength: number; disabled?: boolean; className?: string; placeholder?: string; visible?: boolean;
}): React.JSX.Element {
    const ctx = useContext(Editing), [open, setOpen] = useState(false), [brief, setBrief] = useState(''), [range, setRange] = useState({ start: 0, end: 0 }), [pending, setPending] = useState(false), [error, setError] = useState('');
    const [candidate, setCandidate] = useState<{ text: string; original: string; snapshot: string; start: number; end: number; key: string } | null>(null);
    const active = useRef<AbortController | null>(null), current = useRef(value); current.current = value;
    const key = ctx ? `${ctx.project.id}:${contentKey(ctx.project)}:${context}` : '';
    const latestKey = useRef(key); latestKey.current = key;
    function cancel() { active.current?.abort(); active.current = null; setPending(false); }
    useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
    useEffect(() => { cancel(); }, [key, ctx?.activity, visible]);
    const start = range.end > range.start ? Math.min(range.start, value.length) : 0, end = range.end > range.start ? Math.min(range.end, value.length) : value.length;
    const source = value.slice(start, end), model = ctx?.models.find(m => JSON.stringify([m.provider, m.model]) === ctx.selection);
    const stale = !!candidate && (candidate.snapshot !== value || candidate.key !== key);
    async function generate() {
        if (!ctx || !model || disabled || !visible || active.current || source.length > 8000 || !brief.trim()) return;
        const controller = new AbortController(), snapshot = value, sourceStart = start, sourceEnd = end, requestKey = key;
        active.current = controller; setPending(true); setError('');
        try {
            const result = await ctx.api<EditSuggestion>('edit.suggest', { identityId: ctx.project.identityId, projectId: ctx.project.id, field, source, maxCharacters:maxLength, context: context || (start || end !== value.length ? value.slice(Math.max(0, start - 1000), start) + '\n[编辑部分]\n' + value.slice(end, end + 900) : ''), brief, provider: model.provider, model: model.model, consent: true }, controller.signal);
            if (active.current !== controller || controller.signal.aborted || latestKey.current !== requestKey) return;
            if (!result.text?.trim() || snapshot.length - (sourceEnd - sourceStart) + result.text.length > maxLength) throw Error('EDIT_OUTPUT_INVALID');
            setCandidate({ text: result.text, original: snapshot.slice(sourceStart, sourceEnd), snapshot, start: sourceStart, end: sourceEnd, key: requestKey });
        } catch (e) {
            if (active.current === controller) { const code = e instanceof Error ? e.message : ''; setError(Object.hasOwn(zh, code) ? ctx.t(code as Key) : ctx.t('MODEL_FAILED')); }
        } finally { if (active.current === controller) { active.current = null; setPending(false); } }
    }
    function apply() {
        if (!candidate || disabled || pending || candidate.snapshot !== current.current || candidate.key !== latestKey.current) return;
        onChange(candidate.snapshot.slice(0, candidate.start) + candidate.text + candidate.snapshot.slice(candidate.end));
        setCandidate(null); setRange({ start: 0, end: 0 });
    }
    return <div className="editable-field"><label className="field">{label}{singleLine ? <input disabled={disabled} maxLength={maxLength} value={value} onChange={e => onChange(e.target.value)} onSelect={e => setRange({ start: e.currentTarget.selectionStart ?? 0, end: e.currentTarget.selectionEnd ?? 0 })}/> : <textarea disabled={disabled} className={className} placeholder={placeholder} maxLength={maxLength} value={value} onChange={e => onChange(e.target.value)} onSelect={e => setRange({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}/>}</label>{ctx && <><button type="button" className="inline-ai" disabled={disabled} aria-expanded={open} onClick={() => { if (open) cancel(); setOpen(!open); }}>{ctx.t('editPart')} · {label}</button>{open && <section className="part-assistant" aria-label={`${ctx.t('editPart')} · ${label}`}><p className="muted">{ctx.t(!source.trim()?'editEmptyHelp':start || end !== value.length ? 'editSelection' : 'editWholeField')} · {source.length} {ctx.t('characters')}</p>{source.length > 8000 && <p role="status">{ctx.t('editSelectShorter')}</p>}<div className="actions">{(['editShorter', 'editSpoken', 'editProfessional'] as const).map(k => <button type="button" disabled={pending || disabled} key={k} onClick={() => setBrief(ctx.t(k))}>{ctx.t(k)}</button>)}</div><label className="field">{ctx.t('editInstruction')}<textarea value={brief} maxLength={3000} disabled={pending || disabled} onChange={e => setBrief(e.target.value)}/></label><label className="field">{ctx.t('model')}<select value={ctx.selection} disabled={pending || disabled} onChange={e => ctx.select(e.target.value)}><option value="">{ctx.t('model')}</option>{ctx.models.map(m => <option key={JSON.stringify([m.provider, m.model])} value={JSON.stringify([m.provider, m.model])}>{m.providerName} / {m.name}</option>)}</select></label>{!ctx.models.length && <p>{ctx.t('noModel')} <button onClick={ctx.refreshModels}>{ctx.t('refresh')}</button></p>}<p className="muted">{ctx.t('editConsent')}</p><div className="actions"><button className="primary" disabled={disabled || pending || !model || source.length > 8000 || !brief.trim()} onClick={() => void generate()}>{ctx.t(pending ? 'generating' : 'editGenerate')}</button>{pending && <button onClick={cancel}>{ctx.t('cancelJob')}</button>}</div>{error && <p role="alert">{error}</p>}{candidate && <><div className="edit-comparison"><section><h4>{ctx.t('assistOriginal')}</h4><pre>{candidate.original}</pre></section><section><h4>{ctx.t('editSuggestion')}</h4><pre>{candidate.text}</pre></section></div>{stale && <p role="status">{ctx.t('editStale')}</p>}<div className="actions"><button disabled={disabled || pending || stale} onClick={apply}>{ctx.t('editApply')}</button><button onClick={() => setCandidate(null)}>{ctx.t('editDiscard')}</button></div></>}</section>}</>}</div>;
}

import { useEffect, useRef, useState } from 'react';
import type { Project } from '../contracts.ts';
import type { LibraryAsset, MediaState } from '../media-types.ts';
import { contentKey } from '../media-types.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
export function MediaLibrary({ project, state, api, t, disabled, visible, refresh, onBusy }: { project: Project; state: MediaState | null; api: ClientApi; t: Translate; disabled: boolean; visible: boolean; refresh: () => Promise<void>; onBusy: (busy: boolean) => void }): React.JSX.Element {
    const [items, setItems] = useState<LibraryAsset[]>([]), [message, setMessage] = useState(''), [preview, setPreview] = useState<{ mime: string; url: string } | null>(null), [name, setName] = useState('');
    const alive = useRef(true), locked = useRef(false), audio = useRef<HTMLAudioElement>(null);
    const scope = { identityId: project.identityId, projectId: project.id, key: contentKey(project) };
    const explain = (e: unknown) => { const key = e instanceof Error ? e.message : ''; return Object.hasOwn(zh, key) ? t(key as Key) : t('MEDIA_FAILED'); };
    async function load() { const result = await api<LibraryAsset[]>('media.library.list', scope); if (alive.current) setItems(result); }
    useEffect(() => { alive.current = true; void load().catch(e => setMessage(explain(e))); return () => { alive.current = false; audio.current?.pause(); }; }, [project.id]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
    useEffect(() => { if (!visible) audio.current?.pause(); }, [visible]);
    async function mutate(method: string, params: Record<string, unknown>) {
        if (locked.current || disabled) return;
        locked.current = true; onBusy(true); setMessage('');
        try { await api(method, { ...scope, ...params, version: state?.version }); await refresh(); await load(); if (alive.current) setMessage(t('saved')); }
        catch (e) { if (alive.current) setMessage(explain(e)); }
        finally { locked.current = false; if (alive.current) onBusy(false); }
    }
    async function upload(file: File | undefined, kind: 'music' | 'logo') {
        if (!file || disabled || locked.current) return;
        if (file.size > 32 * 1024 * 1024) { setMessage(t('MEDIA_LIMIT')); return; }
        try {
            const encoded = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]!); r.onerror = reject; r.readAsDataURL(file); });
            await mutate('media.library.import', { base64: encoded, kind, name: (name.trim() || file.name).slice(0, 100) });
        } catch (e) { if (alive.current) setMessage(explain(e)); }
    }
    async function show(item: LibraryAsset) {
        try { const data = await api<{ mime: string; base64: string }>('media.library.preview', { ...scope, libraryId: item.id }); if (alive.current) setPreview({ mime: data.mime, url: URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64), c => c.charCodeAt(0))], { type: data.mime })) }); }
        catch (e) { if (alive.current) setMessage(explain(e)); }
    }
    const logo = state?.logo;
    return <section className="media-library"><h4>{t('assetLibrary')}</h4><p className="muted">{t('assetLibraryHelp')}</p><label className="field">{t('libraryAssetName')}<input maxLength={100} value={name} disabled={disabled} placeholder={t('libraryFilename')} onChange={e => setName(e.target.value)}/></label><div className="library-columns">{(['music','logo'] as const).map(kind => <section key={kind}><h4>{t(kind === 'music' ? 'musicLibrary' : 'logoLibrary')}</h4><label className="field">{t(kind === 'music' ? 'importLibraryMusic' : 'importLibraryLogo')}<input type="file" disabled={disabled} accept={kind === 'music' ? 'audio/*' : 'image/png,image/webp,image/jpeg'} onChange={e => { void upload(e.target.files?.[0], kind); e.target.value = ''; }}/></label>{!items.some(a => a.kind === kind) && <p className="muted">{t('libraryEmpty')}</p>}{items.filter(a => a.kind === kind).map(item => <div className="library-item" key={item.id}><strong>{item.name}</strong>{kind === 'music' && <small>{item.duration.toFixed(1)} s</small>}<div className="actions"><button onClick={() => void show(item)}>{t(kind === 'music' ? 'listenMusic' : 'previewMedia')}</button><button disabled={disabled} onClick={() => void mutate('media.library.use', { libraryId: item.id })}>{t('useInVideo')}</button></div></div>)}</section>)}</div>{preview && <div className="library-preview"><button onClick={() => setPreview(null)}>{t('close')}</button>{preview.mime.startsWith('audio/') ? <audio ref={audio} controls src={preview.url}/> : <img alt={t('logoLibrary')} src={preview.url}/>}</div>}{!!state?.assets.some(a => a.slot === 'music') && <details><summary>{t('projectMusic')}</summary>{state.assets.filter(a => a.slot === 'music' && a.kind === 'audio').map(a => <div className="actions" key={a.id}><span>{a.prompt || a.id.slice(0, 8)}</span><button disabled={disabled} aria-pressed={state.music === a.id} onClick={() => void mutate('media.bind', { assetId: a.id, role: 'music' })}>{t('useMusic')}</button><button disabled={disabled} onClick={() => void mutate('media.library.save', { kind: 'music', assetId: a.id, name: (name.trim() || a.prompt || t('musicTitle')).slice(0, 100) })}>{t('saveToLibrary')}</button></div>)}</details>}<fieldset disabled={disabled}><p>{t('currentMusic')}：{state?.music ? state.assets.find(a => a.id === state.music)?.prompt || t('useMusic') : t('none')}</p><div className="actions"><button onClick={() => void mutate('media.music', { remove: true, volume: state?.volume ?? .12 })}>{t('removeMusic')}</button><label>{t('musicVolume')}<select value={state?.volume ?? .12} onChange={e => void mutate('media.music', { volume: Number(e.target.value) })}>{[0,.05,.12,.25,.5,1].map(v => <option key={v} value={v}>{Math.round(v*100)}%</option>)}</select></label></div><h4>{t('videoLogo')}</h4>{logo ? <><p>{state?.assets.find(a => a.id === logo.assetId)?.prompt || t('videoLogo')}</p><div className="logo-settings"><label>{t('logoPosition')}<select value={logo.position} onChange={e => void mutate('media.logo', { ...logo, position: e.target.value })}>{(['bottom-right','bottom-left','top-right','top-left'] as const).map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label><label>{t('logoSize')}<select value={logo.width} onChange={e => void mutate('media.logo', { ...logo, width: Number(e.target.value) })}>{[.05,.1,.15,.2,.25,.3].map(v => <option key={v} value={v}>{Math.round(v*100)}%</option>)}</select></label><label>{t('logoOpacity')}<select value={logo.opacity} onChange={e => void mutate('media.logo', { ...logo, opacity: Number(e.target.value) })}>{[.25,.5,.75,1].map(v => <option key={v} value={v}>{Math.round(v*100)}%</option>)}</select></label></div><button onClick={() => void mutate('media.logo', { remove: true })}>{t('removeLogo')}</button></> : <p className="muted">{t('noLogo')}</p>}<p className="muted">{t('logoSafeArea')}</p></fieldset>{message && <p role="status">{message}</p>}</section>;
}

import { assetCurrent } from '../media-types.ts';
import { useEffect, useRef, useState } from 'react';
import type { Project } from '../contracts.ts';
import type { MediaState, VoiceTiming } from '../media-types.ts';
import { contentKey, mediaSlots } from '../media-types.ts';
import { defaultVoiceTiming, voiceDuration } from '../voice.ts';
import { NarrationCapture, base64Audio } from './recording.ts';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
export function VoiceStudio({ project, state, api, t, disabled, visible, refresh, onDirty, fixedSlot }: {
    fixedSlot?: string;
    project: Project;
    state: MediaState | null;
    api: ClientApi;
    t: Translate;
    disabled: boolean;
    visible: boolean;
    refresh: () => Promise<void>;
    onDirty: (v: boolean) => void;
}): React.JSX.Element {
    const slots = mediaSlots(project), [slotId, setSlotId] = useState(slots[0]?.id ?? ''), slot = fixedSlot ? slots.find(s => s.id === fixedSlot) : slots.find(s => s.id === slotId) ?? slots[0];
    const [phase, setPhase] = useState<'idle' | 'requesting' | 'recording' | 'finishing'>('idle'), [draft, setDraft] = useState<{
        blob: Blob;
        url: string;
        slot: string;
        key: string;
    } | null>(null), [device, setDevice] = useState(''), [devices, setDevices] = useState<MediaDeviceInfo[]>([]), [seconds, setSeconds] = useState(0), [level, setLevel] = useState(0), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
    const origin = useRef({ slot: '', key: '' }), capture = useRef<NarrationCapture | null>(null), alive = useRef(true), draftRef = useRef(draft), latest = useRef({ visible, disabled, phase });
    draftRef.current = draft;
    latest.current = { visible, disabled, phase };
    const binding = slot ? state?.bindings[slot.id] : undefined, voice = state?.assets.find(a => a.id === binding?.voice && assetCurrent(project,a)), visual = state?.assets.find(a => a.id === binding?.visual && assetCurrent(project,a));
    const [timing, setTiming] = useState<VoiceTiming>(defaultVoiceTiming(1)), [edited, setEdited] = useState(false), [baseVersion, setBaseVersion] = useState(0), [voiceUrl, setVoiceUrl] = useState(''), [visualUrl, setVisualUrl] = useState(''), [peaks, setPeaks] = useState<number[]>([]), [candidate, setCandidate] = useState(''), [previewing, setPreviewing] = useState(false);
    const decodedAudio = useRef<AudioBuffer | null>(null), previewContext = useRef<AudioContext | null>(null), previewSource = useRef<AudioBufferSourceNode | null>(null), takeAudio = useRef<HTMLAudioElement>(null), candidateAudio = useRef<HTMLAudioElement>(null), audio = useRef<HTMLAudioElement>(null), video = useRef<HTMLVideoElement>(null), previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const explain = (error: unknown) => { const code = error instanceof Error ? error.message : ''; return Object.hasOwn(zh, code) ? t(code as Key) : t('RECORDING_FAILED'); };
    const scope = { projectId: project.id, identityId: project.identityId, key: contentKey(project) };
    function stopPreview() { clearInterval(previewTimer.current); const source = previewSource.current; previewSource.current = null; if (source) {
        source.onended = null;
        try {
            source.stop();
        }
        catch { }
    } const ctx = previewContext.current; previewContext.current = null; if (ctx)
        void ctx.close().catch(() => { }); takeAudio.current?.pause(); candidateAudio.current?.pause(); audio.current?.pause(); video.current?.pause(); if (alive.current)
        setPreviewing(false); }
    useEffect(() => { if (!edited) {
        setTiming(binding?.voiceTiming ?? defaultVoiceTiming(voice?.duration ?? 1));
        setBaseVersion(state?.version ?? 0);
    } }, [voice?.id, JSON.stringify(binding?.voiceTiming), state?.version, edited]);
    useEffect(() => { onDirty(phase !== 'idle' || !!draft || edited); }, [phase, draft, edited]);
    useEffect(() => { alive.current = true; return () => { alive.current = false; capture.current?.dispose(); capture.current = null; stopPreview(); }; }, []);
    useEffect(() => () => { if (draft)
        URL.revokeObjectURL(draft.url); }, [draft]);
    useEffect(() => { if (!visible || disabled) {
        stopPreview();
        if (latest.current.phase === 'recording')
            void finish();
        else if (latest.current.phase === 'requesting')
            cancel();
    } }, [visible, disabled]);
    useEffect(() => { const hidden = () => { if (document.hidden) {
        stopPreview();
        if (latest.current.phase === 'recording')
            void finish();
        else
            cancel();
    } }; const blur = () => { if (latest.current.phase === 'recording')
        void finish(); }; document.addEventListener('visibilitychange', hidden); window.addEventListener('blur', blur); return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', blur); }; }, []);
    useEffect(() => { if (phase !== 'recording')
        return; const start = Date.now(); const timer = setInterval(() => { const elapsed = (Date.now() - start) / 1000; setSeconds(elapsed); setLevel(capture.current?.level() ?? 0); if (elapsed >= 120)
        void finish(); }, 100); return () => clearInterval(timer); }, [phase]);
    async function listDevices() { try {
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'));
    }
    catch (e) {
        setMessage(explain(e));
    } }
    function cancel() { const c = capture.current; capture.current = null; c?.dispose(); if (alive.current) {
        setPhase('idle');
        setLevel(0);
    } }
    async function start() {
        if (!slot || capture.current || draftRef.current || busy || disabled || !visible)
            return;
        stopPreview();
        setMessage('');
        setSeconds(0);
        setPhase('requesting');
        const c = new NarrationCapture();
        origin.current = { slot: slot.id, key: contentKey(project) };
        capture.current = c;
        try {
            await c.start(device, code => { if (capture.current === c) {
                cancel();
                setMessage(explain(Error(code)));
            } });
            if (!alive.current || capture.current !== c || !latest.current.visible || latest.current.disabled) {
                c.dispose();
                return;
            }
            setPhase('recording');
            void listDevices();
        }
        catch (e) {
            if (alive.current && capture.current === c) {
                cancel();
                setMessage(explain(e));
            }
        }
    }
    async function finish() {
        const c = capture.current;
        if (!c)
            return;
        capture.current = null;
        setPhase('finishing');
        setLevel(0);
        const { slot: originSlot, key } = origin.current;
        try {
            const blob = await c.stop();
            if (alive.current)
                setDraft({ blob, url: URL.createObjectURL(blob), slot: originSlot, key });
        }
        catch (e) {
            if (alive.current)
                setMessage(explain(e));
        }
        finally {
            c.dispose();
            if (alive.current)
                setPhase('idle');
        }
    }
    async function saveRecording() { if (!draft || busy)
        return; setBusy(true); try {
        await api('media.import', { ...scope, key: draft.key, slot: draft.slot, kind: 'audio', recorded: true, base64: base64Audio(new Uint8Array(await draft.blob.arrayBuffer())) });
        if (alive.current) {
            setDraft(null);
            setMessage(t('recordingSaved'));
        }
        await refresh();
    }
    catch (e) {
        if (alive.current)
            setMessage(explain(e));
    }
    finally {
        if (alive.current)
            setBusy(false);
    } }
    // Load only selected assets. Decode for a waveform without opening the microphone.
    useEffect(() => {
        let live = true;
        const controller = new AbortController(), urls: string[] = [];
        decodedAudio.current = null;
        setVoiceUrl('');
        setVisualUrl('');
        setPeaks([]);
        stopPreview();
        const load = async (id: string) => { const data = await api<{
            mime: string;
            base64: string;
        }>('media.asset', { ...scope, assetId: id }, controller.signal); const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0)); if (!live)
            return null; const url = URL.createObjectURL(new Blob([bytes], { type: data.mime })); urls.push(url); return { url, bytes }; };
        if (voice)
            void load(voice.id).then(async (r) => { if (!r || !live)
                return; setVoiceUrl(r.url); let ctx: AudioContext | undefined; try {
                ctx = new AudioContext();
                const decoded = await ctx.decodeAudioData(r.bytes.buffer), channel = decoded.getChannelData(0), stride = Math.max(1, Math.ceil(channel.length / 160)), values: number[] = [];
                for (let i = 0; i < channel.length; i += stride) {
                    let peak = 0;
                    for (let j = i; j < Math.min(i + stride, channel.length); j++)
                        peak = Math.max(peak, Math.abs(channel[j]!));
                    values.push(peak);
                }
                if (live) {
                    decodedAudio.current = decoded;
                    setPeaks(values);
                }
            }
            catch { /* Audio playback remains usable when waveform decoding is unavailable. */ }
            finally {
                if (ctx)
                    await ctx.close().catch(() => { });
            } }).catch(e => { if (live)
                setMessage(explain(e)); });
        if (visual)
            void load(visual.id).then(r => { if (r && live)
                setVisualUrl(r.url); }).catch(e => { if (live)
                setMessage(explain(e)); });
        return () => { live = false; controller.abort(); urls.forEach(URL.revokeObjectURL); clearTimeout(previewTimer.current); };
    }, [voice?.id, visual?.id]);
    useEffect(() => () => { if (candidate)
        URL.revokeObjectURL(candidate); }, [candidate]);
    function edit(patch: Partial<VoiceTiming>) { stopPreview(); setTiming(v => ({ ...v, ...patch })); setEdited(true); }
    const valid = !!voice && Number.isFinite(timing.start) && Number.isFinite(timing.end) && timing.start >= 0 && timing.end <= voice.duration + .001 && timing.end - timing.start >= .05 && Number.isFinite(timing.offset) && timing.offset >= 0 && timing.offset <= 60 && Number.isFinite(timing.gain) && timing.gain >= 0 && timing.gain <= 1;
    async function saveTiming(remove = false) { if (!voice || !slot || busy)
        return; stopPreview(); setBusy(true); try {
        await api('media.voice', { ...scope, slot: slot.id, assetId: voice.id, version: baseVersion, timing, remove });
        setEdited(false);
        await refresh();
        setMessage(t('saved'));
    }
    catch (e) {
        setMessage(explain(e));
    }
    finally {
        setBusy(false);
    } }
    async function play() {
        if (!audio.current || !valid || !decodedAudio.current)
            return;
        stopPreview();
        const ctx = new AudioContext();
        previewContext.current = ctx;
        try {
            await ctx.resume();
            if (previewContext.current !== ctx || !alive.current)
                return;
            const source = ctx.createBufferSource(), gain = ctx.createGain();
            source.buffer = decodedAudio.current;
            gain.gain.value = timing.gain;
            source.connect(gain);
            gain.connect(ctx.destination);
            previewSource.current = source;
            source.onended = stopPreview;
            const start = ctx.currentTime;
            source.start(start + timing.offset, timing.start, timing.end - timing.start);
            setPreviewing(true);
            if (video.current) {
                video.current.currentTime = 0;
                void video.current.play().catch(() => { });
            }
            audio.current.currentTime = timing.start;
            previewTimer.current = setInterval(() => { const elapsed = ctx.currentTime - start; if (audio.current)
                audio.current.currentTime = Math.min(timing.end, timing.start + Math.max(0, elapsed - timing.offset)); }, 100);
        }
        catch (e) {
            stopPreview();
            setMessage(explain(e));
        }
    }
    async function previewCandidate(id: string) { stopPreview(); try {
        const data = await api<{
            mime: string;
            base64: string;
        }>('media.asset', { ...scope, assetId: id });
        if (alive.current)
            setCandidate(URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64), c => c.charCodeAt(0))], { type: data.mime })));
    }
    catch (e) {
        setMessage(explain(e));
    } }
    const locked = disabled || busy || phase !== 'idle';
    return <section className="voice-studio"><h3>{t('ownVoice')}</h3><p className="muted">{t('ownVoiceHelp')}</p>{!slot && edited && <button onClick={() => setEdited(false)}>{t('resetAlignment')}</button>}{message && <p role="status">{message}</p>}{!fixedSlot && <label className="field">{t('recordShot')}<select disabled={locked || !!draft || edited} value={slot?.id ?? ''} onChange={e => { stopPreview(); setCandidate(''); setSlotId(e.target.value); }}>{slots.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.title}</option>)}</select></label>}<blockquote className="teleprompter">{slot?.body || t('emptyNarration')}</blockquote><div className="actions"><label>{t('microphone')}<select disabled={locked || !!draft} value={device} onChange={e => setDevice(e.target.value)}><option value="">{t('defaultMicrophone')}</option>{devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${t('microphone')} ${i + 1}`}</option>)}</select></label><button disabled={locked} onClick={() => void listDevices()}>{t('refreshMicrophones')}</button><button className="primary" disabled={locked || !!draft || !slot} onClick={() => void start()}>{t('startRecording')}</button>{phase === 'requesting' && <button onClick={cancel}>{t('cancel')}</button>}{phase === 'recording' && <button onClick={() => void finish()}>{t('stopRecording')}</button>}</div>{phase !== 'idle' && <p role="status">{t(phase === 'requesting' ? 'microphoneRequesting' : phase === 'finishing' ? 'recordingProcessing' : 'recordingNow')} · {seconds.toFixed(1)} s <meter min={0} max={1} value={level} aria-label={t('microphoneLevel')}/></p>}
 {draft && <section className="recording-take"><h4>{t('recordingTake')}</h4><audio ref={takeAudio} controls src={draft.url}/><div className="actions"><button disabled={locked} onClick={() => void saveRecording()}>{t('saveRecording')}</button><button disabled={busy} onClick={() => setDraft(null)}>{t('discardRecording')}</button><a href={draft.url} download={`narration-${draft.slot}.${draft.blob.type.includes('mp4') ? 'm4a' : 'webm'}`}>{t('downloadRecording')}</a></div></section>}
 <details open><summary>{t('voiceCandidates')}</summary>{state?.assets.filter(a => a.kind === 'audio' && a.slot === slot?.id).slice(-12).reverse().map(a => <div className="actions" key={a.id}><span>{t(a.origin === 'browser-recording' ? 'ownRecording' : a.origin === 'system-tts' ? 'syntheticVoice' : 'importVoice')} · {a.duration.toFixed(1)} s · {new Date(a.created).toLocaleTimeString()}</span><button disabled={locked} onClick={() => void previewCandidate(a.id)}>{t('previewMedia')}</button><button disabled={locked || !!draft || edited || !assetCurrent(project,a)} aria-pressed={a.id === voice?.id} onClick={() => { setBusy(true); void api('media.bind', { ...scope, slot: a.slot, assetId: a.id, role: 'voice', version: state.version }).then(refresh).catch(e => setMessage(explain(e))).finally(() => setBusy(false)); }}>{t('adoptMedia')}</button></div>)}{candidate && <audio ref={candidateAudio} controls src={candidate}/>}</details>
 {voice && <section className="voice-alignment"><h4>{t('alignVoice')}</h4><p>{t('alignVoiceHelp')}</p>{peaks.length > 0 && <svg viewBox="0 0 1000 90" role="img" aria-label={t('voiceWaveform')} style={{ width: '100%', height: 90, color: 'var(--ink)' }}><rect x={timing.start / voice.duration * 1000} y={0} width={Math.max(0, (timing.end - timing.start) / voice.duration * 1000)} height={90} fill="currentColor" opacity={.12}/>{peaks.map((p, i) => <line key={i} x1={i / peaks.length * 1000} x2={i / peaks.length * 1000} y1={45 - p * 42} y2={45 + p * 42} stroke="currentColor" strokeWidth={3}/>)}</svg>}{voiceUrl && <audio ref={audio} controls src={voiceUrl} onTimeUpdate={() => { if (previewing && audio.current && audio.current.currentTime >= timing.end)
        stopPreview(); }} onEnded={stopPreview}/>}{visualUrl && (visual?.kind === 'video' ? <video ref={video} muted playsInline src={visualUrl} style={{ maxWidth: '100%', maxHeight: 260 }}/> : <img alt={t('previewMedia')} src={visualUrl} style={{ maxWidth: '100%', maxHeight: 260 }}/>)}<fieldset disabled={locked || !!draft}>{(['start', 'end', 'offset', 'gain'] as const).map(field => <label className="field" key={field}>{t(({ start: 'voiceTrimStart', end: 'voiceTrimEnd', offset: 'voiceOffset', gain: 'voiceGain' } as const)[field])}<input type="number" step={field === 'gain' ? 0.1 : 0.01} min={0} max={field === 'gain' ? 1 : field === 'offset' ? 60 : voice.duration} value={timing[field]} onChange={e => edit({ [field]: e.target.valueAsNumber })}/></label>)}<div className="actions"><button disabled={!voiceUrl} onClick={() => edit({ start: audio.current?.currentTime ?? 0 })}>{t('markVoiceStart')}</button><button disabled={!voiceUrl} onClick={() => edit({ end: audio.current?.currentTime ?? voice.duration })}>{t('markVoiceEnd')}</button></div><label className="check"><input type="checkbox" checked={timing.fit} onChange={e => edit({ fit: e.target.checked })}/>{t('fitVoice')}</label><p>{t('alignedDuration')}：{valid ? voiceDuration(slot?.duration ?? 0, voice.duration, timing).toFixed(2) : '—'} s</p><div className="actions"><button disabled={!valid || !voiceUrl || !decodedAudio.current} onClick={() => void play()}>{t('previewAlignment')}</button><button onClick={stopPreview}>{t('stopPreview')}</button><button disabled={!valid || !edited} onClick={() => void saveTiming()}>{t('saveAlignment')}</button><button onClick={() => { stopPreview(); setEdited(false); }}>{t('resetAlignment')}</button><button onClick={() => void saveTiming(true)}>{t('removeVoice')}</button></div></fieldset></section>}
 </section>;
}

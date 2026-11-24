import { fail, object } from './contracts.ts';
import type { VoiceTiming } from './media-types.ts';
export function voiceTiming(value: unknown, duration: number): VoiceTiming {
    const v = object(value);
    if (![v.start, v.end, v.offset, v.gain].every(n => typeof n === 'number' && Number.isFinite(n)) || typeof v.fit !== 'boolean')
        fail('INVALID_VOICE_TIMING');
    const { start, end, offset, gain } = v as unknown as VoiceTiming;
    if (start < 0 || end > duration + 0.001 || end - start < 0.05 || offset < 0 || offset > 60 || gain < 0 || gain > 1 || offset + end - start > 660)
        fail('INVALID_VOICE_TIMING');
    return { start, end: Math.min(end, duration), offset, gain, fit: v.fit };
}
export function defaultVoiceTiming(duration: number): VoiceTiming { return { start: 0, end: duration, offset: 0, gain: 1, fit: false }; }
export function voiceDuration(planned: number, duration: number, timing?: VoiceTiming): number { const t = timing ?? defaultVoiceTiming(duration); const end = t.offset + t.end - t.start; return t.fit ? end : Math.max(planned, end); }

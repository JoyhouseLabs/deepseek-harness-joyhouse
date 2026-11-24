/** Local narration capture. No transcription, model calls or automatic upload. */
export class NarrationCapture {
    private stream: MediaStream | undefined;
    private recorder: MediaRecorder | undefined;
    private chunks: Blob[] = [];
    private context: AudioContext | undefined;
    private analyser: AnalyserNode | undefined;
    private cancelled = false;
    private bytes = 0;
    private pending: {
        resolve: (blob: Blob) => void;
        reject: (error: Error) => void;
    } | undefined;
    async start(deviceId: string, onFailure: (code: string) => void): Promise<void> {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
            throw Error('RECORDER_UNAVAILABLE');
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
        }
        catch (e) {
            throw Error(e instanceof DOMException && e.name === 'NotAllowedError' ? 'MICROPHONE_DENIED' : 'MICROPHONE_UNAVAILABLE');
        }
        if (this.cancelled) {
            stream.getTracks().forEach(t => t.stop());
            throw Error('CANCELLED');
        }
        this.stream = stream;
        try {
            const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m));
            const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 192000, ...(mimeType ? { mimeType } : {}) });
            this.recorder = recorder;
            recorder.ondataavailable = e => { if (!this.cancelled && e.data.size) {
                this.bytes += e.data.size;
                if (this.bytes > 32 * 1024 * 1024) {
                    onFailure('MEDIA_LIMIT');
                    this.dispose();
                }
                else
                    this.chunks.push(e.data);
            } };
            recorder.onerror = () => { onFailure('RECORDING_FAILED'); this.dispose(); };
            recorder.onstop = () => { this.releaseTracks(); const pending = this.pending; this.pending = undefined; if (this.cancelled)
                pending?.reject(Error('CANCELLED'));
            else {
                const blob = new Blob(this.chunks, { type: recorder.mimeType });
                blob.size ? pending?.resolve(blob) : pending?.reject(Error('RECORDING_EMPTY'));
            } this.chunks = []; };
            for (const track of stream.getTracks())
                track.addEventListener('ended', () => { if (!this.cancelled && recorder.state === 'recording') {
                    onFailure('RECORDING_FAILED');
                    this.dispose();
                } }, { once: true });
            // Level metering is optional; capture remains available if Web Audio is unavailable.
            try {
                this.context = new AudioContext();
                await this.context.resume();
                if (this.cancelled)
                    throw Error('CANCELLED');
                this.analyser = this.context.createAnalyser();
                this.analyser.fftSize = 256;
                this.context.createMediaStreamSource(stream).connect(this.analyser);
            }
            catch {
                if (this.cancelled)
                    throw Error('CANCELLED');
            }
            recorder.start(250);
        }
        catch (e) {
            this.dispose();
            throw e;
        }
    }
    level(): number { if (!this.analyser)
        return 0; const data = new Float32Array(256); this.analyser.getFloatTimeDomainData(data); return Math.min(1, Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length) * 5); }
    stop(): Promise<Blob> { const r = this.recorder; if (this.cancelled || !r || r.state !== 'recording')
        return Promise.reject(Error('RECORDING_EMPTY')); return new Promise((resolve, reject) => { const timer = setTimeout(() => { this.dispose(); reject(Error('RECORDING_FAILED')); }, 5000); this.pending = { resolve: blob => { clearTimeout(timer); resolve(blob); }, reject: error => { clearTimeout(timer); reject(error); } }; r.stop(); this.releaseTracks(); }); }
    private releaseTracks(): void { this.stream?.getTracks().forEach(t => t.stop()); this.stream = undefined; const ctx = this.context; this.context = undefined; this.analyser = undefined; if (ctx && ctx.state !== 'closed')
        void ctx.close().catch(() => { }); }
    dispose(): void { this.cancelled = true; this.pending?.reject(Error('CANCELLED')); this.pending = undefined; try {
        if (this.recorder?.state === 'recording')
            this.recorder.stop();
    }
    finally {
        this.releaseTracks();
        this.chunks = [];
    } }
}
export function base64Audio(bytes: Uint8Array): string { let value = ''; for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(value); }

import { videoMaxSeconds } from './series.ts';
import { videoTemplate, type VideoTemplate } from './video-templates.ts';
import {defaultVoiceTiming,voiceDuration} from './voice.ts';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { writeFile, readFile, mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { fail } from './contracts.ts';
import type { Project } from './contracts.ts';
import type { MediaAsset, MediaState } from './media-types.ts';
import { mediaSlots } from './media-types.ts';
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export async function command(exe: string, args: string[], signal?: AbortSignal, timeoutMs = 180000): Promise<string> { return new Promise((resolve, reject) => { const executable = ['ffmpeg', 'ffprobe'].includes(exe) ? ['/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/'].map(p => p + exe).find(existsSync) ?? exe : exe; const child = spawn(executable, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'], ...(signal ? { signal } : {}), env: { ...process.env } }); let out = '', err = ''; const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs); child.stdout.on('data', b => { out += b.toString(); if (out.length > 1024 * 1024)
    child.kill('SIGKILL'); }); child.stderr.on('data', b => { err = (err + b.toString()).slice(-2000); }); child.on('error', () => { clearTimeout(timer); reject(new Error('MEDIA_TOOL_UNAVAILABLE')); }); child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(signal?.aborted ? 'CANCELLED' : 'MEDIA_TOOL_FAILED')); }); }); }
export async function probe(file: string, maxDuration = 660): Promise<{
    duration: number;
    video: boolean;
    audio: boolean;
}> { const data = JSON.parse(await command('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_format', '-show_streams', '-of', 'json', file])); const duration = Number(data.format?.duration); if (!Number.isFinite(duration) || duration <= 0 || duration > maxDuration)
    fail('INVALID_MEDIA'); return { duration, video: data.streams.some((s: {
        codec_type: string;
    }) => s.codec_type === 'video'), audio: data.streams.some((s: {
        codec_type: string;
    }) => s.codec_type === 'audio') }; }
async function textLayer(value: string, color: string, size: number, width: number, height: number, bold = false): Promise<Buffer> {
    if (!value.trim()) return sharp({create:{width:1,height:1,channels:4,background:'#00000000'}}).png().toBuffer();
    const text = await sharp({ text: { text: `<span foreground="${color}"${bold ? ' weight="bold"' : ''}>${escapeHtml(value || ' ')}</span>`, font: `PingFang SC ${size}`, width, dpi:72, rgba:true, wrap:'char', spacing:10 } }).png().toBuffer();
    return sharp(text).resize({width,height,fit:'inside',withoutEnlargement:true}).png().toBuffer();
}
export async function card(title: string, body: string, theme: string, width = 720, height = 1280, template?: VideoTemplate): Promise<Buffer> {
    const dark = theme === 'dark' || theme === 'documentary', warm = theme === 'warm';
    const bg = template?.background ?? (dark ? '#101827' : warm ? '#fff8ed' : '#edf3f9'), fg = template?.foreground ?? (dark ? '#f0f6ff' : '#172b44');
    const w = width - 96;
    const heading = await textLayer(title,fg,52,w,Math.floor(height*.20),true);
    const bodyImage = await textLayer(body,fg,34,w,Math.floor(height*.42));
    const accent = await sharp({create:{width:64,height:6,channels:4,background:template?.accent ?? '#4275b9'}}).png().toBuffer();
    const shapes = template?.layout === 'analysis'
        ? `<path d="M${width*.6} ${height*.76}V${height*.65}H${width*.82}V${height*.54}" fill="none" stroke="${template.accent}" stroke-width="3" opacity=".3"/><circle cx="${width*.6}" cy="${height*.76}" r="10" fill="${template.accent}" opacity=".45"/><circle cx="${width*.82}" cy="${height*.54}" r="10" fill="${template.accent}" opacity=".45"/>`
        : template?.layout === 'steps'
        ? `<rect x="28" y="${height*.32}" width="${width-56}" height="${height*.46}" rx="20" fill="#ffffff" fill-opacity=".75"/><rect x="28" y="${height*.32}" width="6" height="${height*.46}" rx="3" fill="${template.accent}"/><path d="M${width*.65} ${height*.25}H${width*.85}l-12 -12m12 12l-12 12" fill="none" stroke="${template.accent}" stroke-width="4"/>`
        : template ? `<rect x="28" y="54" width="6" height="${height*.19}" rx="3" fill="${template.accent}"/><path d="M48 ${height*.8}H${width-48}" stroke="${template.accent}" stroke-opacity=".25" stroke-width="2"/>` : '';
    const decoration = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${shapes}</svg>`);
    return sharp({create:{width,height,channels:4,background:bg}}).composite([{input:decoration,left:0,top:0},{input:heading,left:48,top:70},{input:accent,left:48,top:Math.floor(height*.29)},{input:bodyImage,left:48,top:Math.floor(height*.35)}]).png().toBuffer();
}
export async function caption(text: string, width: number, template?: VideoTemplate): Promise<Buffer> {
    const input = await textLayer(text,template?.captionForeground ?? 'white',template?.captionSize ?? 28,width-72,108);
    const {height=28}=await sharp(input).metadata();
    return sharp({create:{width,height:140,channels:4,background:template?.captionBackground ?? '#101827dd'}}).composite([{input,left:36,top:Math.floor((140-height)/2)}]).png().toBuffer();
}
export async function narrate(text: string, file: string, signal: AbortSignal): Promise<void> { if (process.platform !== 'darwin')
    fail('TTS_UNAVAILABLE'); const txt = file + '.txt'; await writeFile(txt, text, { mode: 0o600 }); await command('/usr/bin/say', ['-v', 'Tingting', '-r', '185', '-f', txt, '-o', file], signal); }
export async function renderVideo(p: Project, s: MediaState, dir: string, path: (a: MediaAsset) => string, signal: AbortSignal, options: {chapterId?:string;cacheDir?:string;progress?:(completed:number,total:number,cached:number)=>void} = {}): Promise<{
    chapters: {id:string;title:string;seconds:number}[];
    file: string;
    srt: string;
}> {
    const board = p.storyboards!.at(-1)!, [width, height] = board.aspectRatio === '16:9' ? (p.format==='youtube-video'?[1920,1080]:[1280, 720]) : board.aspectRatio === '1:1' ? [720, 720] : [720, 1280], fps = board.fps;
    const template = videoTemplate(board.template);
    let logoFile = '', logoX = '', logoY = '';
    if (s.logo) {
        const asset = s.assets.find(a => a.id === s.logo!.assetId && a.kind === 'image' && a.slot === 'logo');
        if (!asset) fail('INVALID_MEDIA');
        const settings = s.logo, logo = await sharp(path(asset)).resize({ width: Math.round(width * settings.width), height: Math.round(height * .15), fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        for (let i = 3; i < logo.data.length; i += 4) logo.data[i] = Math.round(logo.data[i]! * settings.opacity);
        logoFile = join(dir, 'brand-logo.png'); await sharp(logo.data, { raw: logo.info }).png().toFile(logoFile);
        logoX = settings.position.endsWith('right') ? 'W-w-24' : '24';
        logoY = settings.position.startsWith('bottom') ? `H-h-${(template?.captionBottom ?? 30) + 160}` : '24';
    }
    let time = 0, cached = 0;
    const chapters: {id:string;title:string;seconds:number}[]=[];
    if (options.cacheDir) await mkdir(options.cacheDir,{recursive:true,mode:0o700});
    const slots=mediaSlots(p).filter(s=>!options.chapterId || board.shots.find(x=>x.id===s.id)?.chapterId===options.chapterId);
    if (!slots.length) fail('CHAPTER_REQUIRED');
    const cues: string[] = [], segments: string[] = [], durations: number[] = [];
    const stamp = (v: number) => { const ms = Math.round(v * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
    for (const [i, slot] of slots.entries()) {
        signal.throwIfAborted();
        const binding = s.bindings[slot.id], visual = s.assets.find(a => a.id === binding?.visual), voice = s.assets.find(a => a.id === binding?.voice);
        if (!visual)
            fail('VISUAL_REQUIRED');
        const timing=voice?(binding?.voiceTiming??defaultVoiceTiming(voice.duration)):null;
        const duration = Math.ceil((voice?voiceDuration(slot.duration,voice.duration,timing!):slot.duration)*fps)/fps;
        const captionStart=timing?.offset??0,captionEnd=timing?timing.offset+timing.end-timing.start:duration;
        const voiceFilter=timing?`atrim=start=${timing.start}:end=${timing.end},asetpts=PTS-STARTPTS,volume=${timing.gain},adelay=${Math.round(timing.offset*1000)}:all=1,`:'';
        if (Math.round((time + duration)*fps) > videoMaxSeconds(p,true)*fps)
            fail('VIDEO_DURATION_LIMIT');
        const chapter=board.chapters?.find(c=>c.id===board.shots.find(x=>x.id===slot.id)?.chapterId);
        if(chapter && !chapters.some(c=>c.id===chapter.id)) chapters.push({id:chapter.id,title:chapter.title,seconds:time});
        const digest=createHash('sha256').update(JSON.stringify(['segment-v3',slot,visual.id,voice?.id,timing,width,height,fps,board.style,board.template,s.logo])).digest('hex');
        const cache=options.cacheDir?join(options.cacheDir,digest+'.mp4'):undefined;
        const out = join(dir, `segment-${i}.mp4`), cap = join(dir, `caption-${i}.png`);
        await writeFile(cap, await caption(slot.subtitle || slot.body, width, template), { mode: 0o600 });
        const input = visual.kind === 'video' ? ['-protocol_whitelist', 'file,pipe', '-i', path(visual)] : ['-loop', '1', '-framerate',String(fps), '-i', path(visual)];
        const motion = visual.kind === 'image' && (template ? template.motion === 'slow-zoom' : board.style === 'animation') ? `,zoompan=z='min(1+on*0.0003,1.08)':d=1:s=${width}x${height}:fps=${fps}` : '';
        const args = ['-hide_banner', '-loglevel', 'error', '-y', ...input, '-loop', '1', '-framerate',String(fps), '-i', cap, ...(voice ? ['-protocol_whitelist', 'file,pipe', '-i', path(voice)] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),  '-filter_complex_threads', '1', '-filter_complex', `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1${motion},tpad=stop_mode=clone:stop_duration=${duration}[v];[v][1:v]overlay=0:H-h-${template?.captionBottom ?? 30}:enable='between(t,${captionStart},${captionEnd})'[vout];[2:a]${voiceFilter}apad,aresample=48000[aout]`, '-map', '[vout]', '-map', '[aout]', '-t', String(duration), '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', out];
        let reusable=false;
        if(cache && existsSync(cache)) { try {const info=await probe(cache);reusable=info.video && info.audio && Math.abs(info.duration-duration)<.15;} catch {} }
        if(reusable) cached++;
        else {
            await command('ffmpeg', args, signal);
            if(logoFile) {
                const branded=join(dir,`branded-${i}.mp4`);
                await command('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',out,'-loop','1','-framerate',String(fps),'-i',logoFile,'-filter_complex_threads','1','-filter_complex',`[0:v][1:v]overlay=${logoX}:${logoY}:shortest=1[v]`,'-map','[v]','-map','0:a','-t',String(duration),'-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','copy',branded],signal);
                await rename(branded,out);
            }
            if(cache){await rename(out,cache);}
        }
        segments.push(cache??out);durations.push(duration);
        options.progress?.(i+1,slots.length,cached);
        cues.push(`${i + 1}\n${stamp(time+captionStart)} --> ${stamp(time+captionEnd)}\n${(slot.subtitle || slot.body).replace(/<[^>]*>/g, '').replace(/-->/g, '→')}\n`);
        time = Math.round((time + duration)*fps)/fps;
    }
    const list = join(dir, 'segments.txt');
    await writeFile(list, segments.map((f,i) => `file '${f.replace(/'/g, "'\\''")}'\nduration ${durations[i]}`).join('\n'), { mode: 0o600 });
    const joined = join(dir, 'joined.mp4');
    await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-protocol_whitelist', 'file,pipe', '-i', list, '-c', 'copy', joined], signal,1800000);
    const music = s.assets.find(a => a.id === s.music), file = join(dir, 'output.mp4');
    if (music)
        await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', joined, '-stream_loop', '-1', '-protocol_whitelist', 'file,pipe', '-i', path(music), '-filter_complex_threads', '1', '-filter_complex', `[1:a]volume=${s.volume},afade=t=out:st=${Math.max(0, time - 2)}:d=2[bg];[0:a][bg]amix=inputs=2:duration=first:normalize=0[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-t', String(time), '-movflags', '+faststart', file], signal,1800000);
    else
        await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', joined, '-c', 'copy', '-t',String(time), '-movflags', '+faststart', file], signal,1800000);
    return { file, srt: cues.join('\n'), chapters };
}
export async function articleHtml(p: Project, s: MediaState, path: (a: MediaAsset) => string): Promise<string> { const sections = await Promise.all(mediaSlots(p).map(async (slot) => { const a = s.assets.find(a => a.id === s.bindings[slot.id]?.visual); return `<section><h2>${escapeHtml(slot.title)}</h2>${a?.kind === 'image' ? `<img alt="${escapeHtml(slot.title)}" src="data:${a.mime};base64,${(await readFile(path(a))).toString('base64')}">` : ''}<p>${escapeHtml(slot.body).replace(/\n/g, '<br>')}</p></section>`; })); return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(p.title)}</title><style>body{max-width:720px;margin:40px auto;padding:24px;font:18px/1.8 system-ui;color:#203047}h1{font-size:30px}img{max-width:100%;height:auto}section{margin:32px 0}a{overflow-wrap:anywhere}</style><h1>${escapeHtml(p.title)}</h1>${sections.join('')}<h2>资料来源</h2><ul>${p.references.map(r => `<li>${escapeHtml(r.title)} ${r.url ? `<a href="${escapeHtml(r.url)}" rel="noreferrer">${escapeHtml(r.url)}</a>` : ''}</li>`).join('')}</ul></html>`; }

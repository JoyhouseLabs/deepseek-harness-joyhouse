import { EpisodeMedia } from './episode-media.ts';
import { requirePublication } from './publication.ts';
import { seriesChanged, episodePlatform } from './series.ts';
import { xPackage } from './x-posts.ts';
import { renderReadiness } from './render-readiness.ts';
import { streamMedia } from './media-stream.ts';
import { isVideoFormat, isXFormat } from './contracts.ts';
import { cloudMediaPrices } from './media-pricing.ts';
import { MEDIA_CAPABILITIES, generationSpec, mediaPrice } from './media-options.ts';
import { cloudGatewayFetch } from './gateway-transport.ts';
import { acceptsFirstFrame, ModelCatalog, catalogView, resolveModel } from './catalog.ts';
import { adapterFor } from './adapters.ts';
import { GenerationQueue } from './queue.ts';
import { referenceDataUrl } from './media-reference.ts';
import { MediaGatewaySettings, type MediaCredentials } from './media-gateway.ts';
import { videoTemplate } from './video-templates.ts';
import {voiceTiming} from './voice.ts';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, rm, stat, copyFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { CreatorStore } from './store.ts';
import { fail, object, text, StudioError } from './contracts.ts';
import type { Project, RequestData } from './contracts.ts';
import { contentKey, assetCurrent, mediaSlots, emptyMedia } from './media-types.ts';
import type { MediaState, MediaJob, MediaAsset, LibraryAsset, LogoPlacement } from './media-types.ts';
import { CompatibleMediaProviderAdapter, GenerationProviderTransportError, runtimeGenerationConfiguration } from './aiai.ts';
import type { GenerationTaskSnapshot } from './aiai-types.ts';
import { command, probe, card, narrate, renderVideo, articleHtml } from './render.ts';
import { downloadMedia, downloadGatewayVideo } from './media-download.ts';
import { reviewed } from './workflow.ts';
const adapter = new CompatibleMediaProviderAdapter();
export class ProductionService {
    private episodeMedia:EpisodeMedia;
    private active = new Map<string, AbortController>();
    private libraryPending = new Set<string>();
    private tasks = new Set<Promise<void>>();
    private disposed = false;
    readonly store: CreatorStore;
    readonly root: string;
    readonly credentials: MediaCredentials;
    private gateway: MediaGatewaySettings;
    private configuring = false;
    private readonly catalog: ModelCatalog;
    private readonly queue = new GenerationQueue(2);
    private readonly cloudTransport: (originAddress?: string) => typeof fetch;
    constructor(store: CreatorStore, root: string, credentials: MediaCredentials, dependencies: { cloudTransport?: (originAddress?: string) => typeof fetch } = {}) { this.store = store; this.root = root; this.credentials = credentials; this.cloudTransport = dependencies.cloudTransport ?? cloudGatewayFetch; this.catalog = new ModelCatalog(store.db); this.gateway = new MediaGatewaySettings(store, credentials, this.catalog, this.cloudTransport); this.episodeMedia=new EpisodeMedia(store,join(root,'episodes'),(...args)=>this.normalizedAsset(...args),(...args)=>this.asset(...args),(p,id)=>{const asset=this.state(p.id).assets.find(a=>a.id===id);if(!asset)fail('NOT_FOUND');return {asset,file:this.path(p,asset)};}); store.db.exec('CREATE TABLE IF NOT EXISTS production (id TEXT PRIMARY KEY, document TEXT NOT NULL); CREATE TABLE IF NOT EXISTS production_config (id INTEGER PRIMARY KEY,document TEXT NOT NULL); CREATE TABLE IF NOT EXISTS production_library (id TEXT PRIMARY KEY,identity_id TEXT NOT NULL,document TEXT NOT NULL);'); for (const row of store.db.prepare('SELECT id,document FROM production').all()) {
        const s = JSON.parse(row.document as string) as MediaState;
        let changed = false;
        for (const j of s.jobs)
            if (j.status === 'running') {
                j.status = j.taskId ? 'waiting' : j.kind === 'image' || j.kind === 'video' ? 'unknown' : 'failed';
                j.error = 'INTERRUPTED';
                changed = true;
            }
        if (changed)
            this.save(row.id as string, s);
    } }
    state(id: string): MediaState { const row = this.store.db.prepare('SELECT document FROM production WHERE id=?').get(id); return row ? JSON.parse(row.document as string) as MediaState : emptyMedia(); }
    private save(id: string, s: MediaState): void { if (this.disposed)
        return; s.version++; const json = JSON.stringify(s); if (json.length > 16 * 1024 * 1024)
        fail('LIMIT'); this.store.db.prepare('INSERT INTO production VALUES (?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(id, json); }
    config() { return this.gateway.current(); }
    path(p: Project, a: MediaAsset): string { return join(this.root, p.id, a.id); }
    private project(d: RequestData): Project { const p = this.store.read().projects.find(p => p.id === d.projectId && p.identityId === d.identityId); if (!p)
        fail('NOT_FOUND'); return p; }
    private current(p: Project, d: RequestData): void { if (d.key !== contentKey(p) || !mediaSlots(p).length)
        fail('MEDIA_STALE'); }
    private recipe(p: Project, s: MediaState, chapterId?:string): string { return createHash('sha256').update(JSON.stringify([contentKey(p), s.bindings, s.music, s.volume, ...(s.logo ? [s.logo] : []), ...(chapterId?[chapterId]:[])])).digest('hex'); }
    async call(method: string, input: unknown): Promise<unknown> {
        if (this.disposed)
            fail('UNAVAILABLE');
        const d = object(input);
        if(method.startsWith('media.episode.'))return this.episodeMedia.call(method,d);
        if (method === 'media.config') return this.gateway.publicState();
        if (method === 'media.cloud.status') return this.gateway.cloudStatus();
        if (method === 'media.configure' || method === 'media.cloud.connect' || method === 'media.cloud.disconnect') {
            if (this.active.size || this.configuring) fail('BUSY');
            this.configuring = true;
            try { return method === 'media.cloud.connect' ? await this.gateway.connectCloud(d) : method === 'media.cloud.disconnect' ? this.gateway.disconnectCloud() : await this.gateway.save(d); } finally { this.configuring = false; }
        }
        if (method === 'media.test' || method === 'media.catalog') {
            const snapshot = await this.config();
            if (snapshot.authorization === 'account' && !snapshot.credentialId) fail('CLOUD_AUTH_INVALID');
            const apiKey = await this.credentials.read(snapshot.credentialId);
            if (!apiKey)
                fail('AIAI_KEY_REQUIRED');
            const transport = snapshot.mode === 'cloud' ? this.cloudTransport(snapshot.originAddress) : fetch;
            let models: readonly string[] = [];
            try {
                models = await adapter.listModels({ apiKey, config: runtimeGenerationConfiguration(snapshot.baseUrl, snapshot.imageModel, snapshot.videoModel, snapshot.protocol), ...(snapshot.mode === 'cloud' ? {fetch:transport} : {}) });
            }
            catch {
                // The explicit connection test keeps reporting failures; the background catalog read falls back to the last known list.
                if (method === 'media.test')
                    fail('AIAI_CONNECTION_FAILED');
            }
            const catalog = await this.catalog.refresh({ baseUrl: snapshot.baseUrl, apiKey, transport });
            // Reference prices come from the gateway's own billing. The static sheet only covers a gateway that publishes none.
            const dynamic = catalog.models.flatMap(model => { const price = mediaPrice(model); return price ? [price] : []; });
            const dynamicIds = new Set(dynamic.map(price => `${price.kind}:${price.id}`));
            const prices = [...(snapshot.mode === 'cloud' ? (await cloudMediaPrices(snapshot.originAddress, transport)).filter(price => !dynamicIds.has(`${price.kind}:${price.id}`)) : []), ...dynamic];
            return {models, prices, capabilities:MEDIA_CAPABILITIES.filter(c=>models.includes(c.id)), imageModelAvailable:models.includes(snapshot.imageModel),videoModelAvailable:models.includes(snapshot.videoModel), catalog: catalogView(catalog, models)};
        }
        if (method === 'media.tools') {
            const results = await Promise.allSettled([command('ffmpeg', ['-version']), command('ffprobe', ['-version'])]);
            return { ffmpeg: results.every(r => r.status === 'fulfilled'), tts: process.platform === 'darwin' };
        }
        const p = this.project(d), s = this.state(p.id);
        if (method.startsWith('media.library.')) {
            if (method === 'media.library.list' || method === 'media.library.preview') return this.library(method, p, d);
            if (this.libraryPending.has(p.identityId)) fail('BUSY');
            this.libraryPending.add(p.identityId);
            try { return await this.library(method, p, d); } finally { this.libraryPending.delete(p.identityId); }
        }
        if (method === 'media.state')
            return { ...s, jobs: s.jobs.map(({config: _config, inputDigest: _digest, ...job}) => job), currentRecipe: this.recipe(p, s), chapterRecipes: Object.fromEntries((p.storyboards?.at(-1)?.chapters??[]).map(c=>[c.id,this.recipe(p,s,c.id)])) };
        if(method==='media.release.package') {
            this.current(p,d);const publication=requirePublication(p);
            if(p.series&&seriesChanged(p,this.store.read().series?.find(s=>s.id===p.series!.seriesId)))fail('SERIES_CONFLICT');
            const platform=episodePlatform(p)??p.format;
            const safe=(value:string)=>value.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,80)||'publication';
            const prefix=safe(platform+'-'+publication.title);
            const selected=isVideoFormat(p.format)?s.assets.filter(a=>a.kind==='render'&&!a.chapterId&&assetCurrent(p,a)&&a.recipe===this.recipe(p,s)).slice(-1):mediaSlots(p).map(slot=>s.assets.find(a=>a.id===s.bindings[slot.id]?.visual&&a.kind==='image'&&assetCurrent(p,a)));
            if(!selected.length||selected.some(a=>!a))fail('PUBLICATION_MEDIA_REQUIRED');
            const files=selected.map((a,i)=>({assetId:a!.id,filename:prefix+'-'+(i+1)+(a!.kind==='render'?'.mp4':'.png'),kind:a!.kind}));
            const data={schema:'joyhouse.publication.v1',status:'local-export-not-published',projectId:p.id,platform,publication,series:p.series?{seriesId:p.series.seriesId,seasonId:p.series.seasonId,episodeId:p.series.episodeId,revisionId:p.series.revisionId}:undefined,files};
            const copy=[publication.title,publication.caption,publication.tags,'封面文案：'+publication.coverText,'置顶评论：'+publication.pinnedComment,'结尾定调（已包含在成片中）：'+publication.closingLine].join('\n\n');
            return {name:prefix,json:JSON.stringify(data,null,2),text:copy,files};
        }
        if (method === 'media.publication') {
            this.current(p,d);
            const a=s.assets.find(a=>a.id===d.assetId && a.kind==='render' && !a.chapterId);
            if(p.format!=='youtube-video' || !a || a.key!==contentKey(p) || a.recipe!==this.recipe(p,s))fail('MEDIA_STALE');
            if(!reviewed(p))fail('REVIEW_REQUIRED');
            const publication=p.storyboards!.at(-1)!.publication;
            const chapters=(a.chapters??[]).map(c=>{const sec=Math.floor(c.seconds);return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')} ${c.title}`;}).join('\n');
            return {title:publication?.title??p.title,description:[publication?.description??'',chapters,p.references.map(r=>`${r.title} ${r.url}`).join('\n')].filter(Boolean).join('\n\n'),tags:publication?.tags??'',thumbnailText:publication?.thumbnailText??p.title,renderId:a.id,duration:a.duration,status:'local-export-not-published'};
        }
        if(method==='media.thumbnail') {
            this.current(p,d);if(p.format!=='youtube-video')fail('VIDEO_ONLY');
            if(!reviewed(p))fail('REVIEW_REQUIRED');
            const b=p.storyboards!.at(-1)!;
            return {mime:'image/png',base64:(await card(b.publication?.thumbnailText||p.title,'','documentary',1280,720,videoTemplate(b.template))).toString('base64')};
        }
        if (method === 'media.asset') {
            const a = s.assets.find(a => a.id === d.assetId);
            if (!a)
                fail('NOT_FOUND');
            if (a.bytes>100*1024*1024) fail('MEDIA_LIMIT');
            return { mime: a.mime, base64: (await readFile(this.path(p, a))).toString('base64') };
        }
        if (method === 'media.x.export') {
            this.current(p, d);
            if (!isXFormat(p.format)) fail('INVALID_INPUT');
            if (!reviewed(p)) fail('REVIEW_REQUIRED');
            const pkg = xPackage(p);
            return { ...pkg, posts: pkg.posts.map(post => {
                const id = s.bindings[post.id]?.visual, a = id ? s.assets.find(a => a.id === id) : undefined;
                if (id && (!a || a.kind !== 'image' || a.slot !== post.id || !assetCurrent(p, a))) fail('MEDIA_STALE');
                return { ...post, image: a ? { assetId: a.id, filename: `post-${post.position}.png`, mime: a.mime } : null };
            }) };
        }
        if (method === 'media.x.images') {
            if (!isXFormat(p.format)) fail('INVALID_INPUT');
            return this.store.read().projects.filter(source => source.identityId === p.identityId).flatMap(source =>
                this.state(source.id).assets.filter(a => a.kind === 'image' && a.slot !== 'logo' && assetCurrent(source,a)).slice(-100).map(a => ({ projectId: source.id, title: source.title, assetId: a.id, slot: a.slot, created: a.created })));
        }
        if (method === 'media.x.reuse') {
            this.current(p, d);
            if (!isXFormat(p.format)) fail('INVALID_INPUT');
            const slot = text(d.slot,80,true);
            if (!mediaSlots(p).some(s => s.id === slot)) fail('INVALID_INPUT');
            const source = this.project({projectId:d.sourceProjectId,identityId:p.identityId});
            const a = this.state(source.id).assets.find(a => a.id === d.assetId && a.kind === 'image' && a.slot !== 'logo');
            if (!a || !assetCurrent(source,a)) fail('MEDIA_STALE');
            const bytes = await readFile(this.path(source,a));
            this.current(this.project(d),d);
            if (!assetCurrent(this.project({projectId:source.id,identityId:p.identityId}),a)) fail('MEDIA_STALE');
            // An independent candidate: importing never changes the selected attachment.
            const copy = await this.asset(p,bytes,'image',slot,'import',a.prompt,contentKey(p));
            return {id:copy.id};
        }
        if (method === 'media.unbind') {
            this.current(p,d);
            if (!isXFormat(p.format) || d.role !== 'visual' || !mediaSlots(p).some(s => s.id === d.slot)) fail('INVALID_INPUT');
            if (d.version !== s.version) fail('CONFLICT');
            const slot = text(d.slot,80,true);
            if (s.bindings[slot]) delete s.bindings[slot]!.visual;
            this.save(p.id,s); return {saved:true};
        }
        if (method === 'media.html') {
            if (isXFormat(p.format)) fail('INVALID_INPUT');
            this.current(p, d);
            if (d.export === true && !reviewed(p))
                fail('REVIEW_REQUIRED');
            if(Object.values(s.bindings).some(b=>b.visual&&s.assets.find(a=>a.id===b.visual)?.key!==contentKey(p)))fail('MEDIA_STALE');
            return { html: await articleHtml(p, s, a => this.path(p, a)) };
        }
        if (method === 'media.export') {
            this.current(p, d);
            if (!reviewed(p))
                fail('REVIEW_REQUIRED');
            const a = s.assets.find(a => a.id === d.assetId);
            if (!a || !assetCurrent(p,a) || a.kind === 'render' && a.recipe !== this.recipe(p, s,a.chapterId))
                fail('MEDIA_STALE');
            if(d.format==='srt'){if(a.kind!=='render')fail('INVALID_MEDIA');return {mime:'application/x-subrip',base64:(await readFile(this.path(p,a)+'.srt')).toString('base64')};}
            if (a.bytes>100*1024*1024) fail('MEDIA_LIMIT');
            return { mime: a.mime, base64: (await readFile(this.path(p, a))).toString('base64') };
        }
        if (method === 'media.bind') {
            this.current(p, d);
            if (d.version !== s.version)
                fail('CONFLICT');
            const a = s.assets.find(a => a.id === d.assetId);
            if (!a)
                fail('NOT_FOUND');
            if (d.role === 'music') {
                if (a.kind !== 'audio')
                    fail('INVALID_MEDIA');
                s.music = a.id;
            }
            else {
                const slot = text(d.slot, 80, true);
                if (!mediaSlots(p).some(x => x.id === slot) || !assetCurrent(p,a) || a.slot !== slot)
                    fail('MEDIA_STALE');
                const role = d.role;
                if (role !== 'visual' && role !== 'voice')
                    fail('INVALID_INPUT');
                if (role === 'visual' && !['image', 'video'].includes(a.kind) || role === 'voice' && a.kind !== 'audio')
                    fail('INVALID_MEDIA');
                s.bindings[slot] = { ...s.bindings[slot], [role]: a.id };
                if(role==='voice')delete s.bindings[slot]!.voiceTiming;
            }
            this.save(p.id, s);
            return { saved: true };
        }
        if(method==='media.voice') {
            this.current(p,d);if(!isVideoFormat(p.format))fail('VIDEO_ONLY');
            if(d.version!==s.version)fail('CONFLICT');
            const slot=text(d.slot,80,true),binding=s.bindings[slot];
            if(!mediaSlots(p).some(x=>x.id===slot)||!binding?.voice||binding.voice!==d.assetId)fail('MEDIA_STALE');
            const asset=s.assets.find(a=>a.id===binding.voice);
            if(!asset||asset.kind!=='audio'||asset.slot!==slot||!assetCurrent(p,asset))fail('MEDIA_STALE');
            if(d.remove===true){delete binding.voice;delete binding.voiceTiming;}
            else binding.voiceTiming=voiceTiming(d.timing,asset.duration);
            this.save(p.id,s);return {saved:true};
        }
        if (method === 'media.logo') {
            this.current(p, d); if (!isVideoFormat(p.format)) fail('VIDEO_ONLY');
            if (d.version !== s.version) fail('CONFLICT');
            if (d.remove === true) delete s.logo;
            else {
                const a = s.assets.find(a => a.id === d.assetId && a.slot === 'logo' && a.kind === 'image');
                if (!a) fail('NOT_FOUND');
                const position = d.position as LogoPlacement['position'], width = d.width, opacity = d.opacity;
                if (!['bottom-left','bottom-right','top-left','top-right'].includes(position) || typeof width !== 'number' || !Number.isFinite(width) || width < .05 || width > .3 || typeof opacity !== 'number' || !Number.isFinite(opacity) || opacity < .1 || opacity > 1) fail('INVALID_INPUT');
                s.logo = { assetId: a.id, position, width, opacity };
            }
            this.save(p.id, s); return { saved: true };
        }
        if (method === 'media.music') {
            this.current(p, d);
            if (d.version !== s.version)
                fail('CONFLICT');
            const volume = Number(d.volume);
            if (!Number.isFinite(volume) || volume < 0 || volume > 1)
                fail('INVALID_INPUT');
            if (d.remove === true)
                s.music = null;
            s.volume = volume;
            this.save(p.id, s);
            return { saved: true };
        }
        if (method === 'media.import') {
            this.current(p, d);
            const slot = text(d.slot, 80, true);
            if (slot !== 'music' && !mediaSlots(p).some(x => x.id === slot))
                fail('INVALID_INPUT');
            const encoded = text(d.base64, 45 * 1024 * 1024, true);
            if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
                fail('INVALID_MEDIA');
            const kind = d.kind;
            if (kind !== 'image' && kind !== 'video' && kind !== 'audio' || slot === 'music' && kind !== 'audio')
                fail('INVALID_MEDIA');
            const bytes = Buffer.from(encoded, 'base64');
            if (bytes.length > 32 * 1024 * 1024)
                fail('MEDIA_LIMIT');
            const a = await this.asset(p, bytes, kind, slot, d.recorded===true&&kind==='audio'&&slot!=='music'?'browser-recording':'import', '', contentKey(p));
            return { id: a.id };
        }
        if (method === 'media.cancel') {
            const j = s.jobs.find(j => j.id === d.id);
            if (!j)
                fail('NOT_FOUND');
            if (j.status === 'running' || j.status === 'waiting') {
                j.status = j.taskId ? 'waiting' : 'cancelled';
                j.error = j.taskId ? 'REMOTE_TASK_CONTINUES' : 'CANCELLED';
                this.save(p.id, s);
                this.active.get(j.id)?.abort();
            }
            return { saved: true };
        }
        if (method === 'media.reconcile') {
            const j = s.jobs.find(j => j.id === d.id);
            if (!j || !['waiting', 'unknown'].includes(j.status) || this.active.has(j.id))
                fail('INVALID_JOB');
            if (d.checked !== true)
                fail('CONSENT_REQUIRED');
            const taskId = text(d.taskId, 256);
            if (taskId && !/^[A-Za-z0-9._:-]+$/.test(taskId))
                fail('INVALID_INPUT');
            if (taskId) {
                j.taskId = taskId;
                j.status = 'waiting';
                j.error = '';
            }
            else {
                j.status = 'failed';
                j.error = 'PROVIDER_CHECKED';
            }
            this.save(p.id, s);
            return { saved: true };
        }
        if (method === 'media.resume') {
            const j = s.jobs.find(j => j.id === d.id);
            if (!j || !j.taskId || j.status !== 'waiting')
                fail('INVALID_JOB');
            if (this.active.size)
                fail('BUSY');
            j.status = 'running';
            j.error = '';
            this.save(p.id, s);
            this.launch(p, j, true);
            return { id: j.id };
        }
        if (method === 'media.start') {
            this.current(p, d);
            const id = text(d.operationId, 80, true);
            const inputDigest=createHash('sha256').update(JSON.stringify({key:d.key,kind:d.kind,slot:d.slot??'',chapterId:d.chapterId??'',prompt:d.prompt??'',consent:d.consent===true,...(d.durationSeconds !== undefined ? {durationSeconds:d.durationSeconds} : {}),...(d.firstFrameAssetId === undefined ? {} : {firstFrameAssetId:d.firstFrameAssetId})})).digest('hex');
            const previous = s.jobs.find(j => j.id === id);
            if (previous) { if(previous.inputDigest&&previous.inputDigest!==inputDigest)fail('OPERATION_CONFLICT'); return { id }; }
            if (this.active.size)
                fail('BUSY');
            if (s.jobs.length >= (p.format==='youtube-video'?1500:200))
                fail('LIMIT');
            const kind = d.kind;
            if (!['cards', 'voice', 'render', 'image', 'video'].includes(kind as string))
                fail('INVALID_INPUT');
            if (kind !== 'video' && d.firstFrameAssetId !== undefined) fail('INVALID_INPUT');
            if ((kind === 'voice' || kind === 'render' || kind === 'video') && !isVideoFormat(p.format))
                fail('VIDEO_ONLY');
            const slot = typeof d.slot === 'string' ? text(d.slot, 80) : '';
            if (['image', 'video', 'voice'].includes(kind as string) && !mediaSlots(p).some(x => x.id === slot))
                fail('INVALID_INPUT');
            const chapterId=d.chapterId===undefined?undefined:text(d.chapterId,60,true);
            if(chapterId && (!['render','cards'].includes(String(kind)) || !p.storyboards?.at(-1)?.chapters?.some(c=>c.id===chapterId))) fail('CHAPTER_REQUIRED');
            if(chapterId && kind==='cards' && !p.storyboards!.at(-1)!.shots.some(s=>s.chapterId===chapterId))fail('CHAPTER_INCOMPLETE');
            if(kind==='render') { const check=renderReadiness(p,s,chapterId); if(check.reason)fail(check.reason); }
            const paid = kind === 'image' || kind === 'video';
            const gatewaySnapshot = await this.config();
            const shot = mediaSlots(p).find(x => x.id === slot);
            const seconds = d.durationSeconds ?? shot?.duration;
            const generation = paid ? generationSpec(kind as 'image'|'video', p.storyboards?.at(-1)?.aspectRatio ?? '1:1', Number(seconds)) : undefined;
            const descriptor = kind === 'image' || kind === 'video' ? resolveModel(this.catalog.current(), gatewaySnapshot.protocol, kind, kind === 'image' ? gatewaySnapshot.imageModel : gatewaySnapshot.videoModel) : null;
            if (kind === 'video' && (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < (descriptor!.outputs.seconds?.min ?? 1) || seconds > (descriptor!.outputs.seconds?.max ?? 60))) fail('MEDIA_DURATION_UNSUPPORTED');
            if (paid && gatewaySnapshot.mode === 'cloud' && descriptor!.source === 'unknown') fail('MEDIA_MODEL_UNAVAILABLE');
            if (kind === 'video' && d.firstFrameAssetId !== undefined && !acceptsFirstFrame(descriptor!)) fail('MEDIA_REFERENCE_UNSUPPORTED');
            if (paid && descriptor!.source !== 'unknown' && !descriptor!.outputs.ratios.includes(p.storyboards?.at(-1)?.aspectRatio ?? '1:1')) fail('MEDIA_RATIO_UNSUPPORTED');
            if (paid) {
                if (d.consent !== true)
                    fail('CONSENT_REQUIRED');
                if (this.configuring) fail('BUSY');
                if (gatewaySnapshot.authorization === 'account' && !gatewaySnapshot.credentialId) fail('CLOUD_AUTH_INVALID');
                if (!await this.credentials.read(gatewaySnapshot.credentialId))
                    fail('AIAI_KEY_REQUIRED');
                if (gatewaySnapshot.mode==='cloud') {
                    const auth=await this.gateway.cloudStatus(gatewaySnapshot);
                    if(auth.state==='disconnected') fail('CLOUD_AUTH_INVALID');
                    if(auth.state==='expired') fail('CLOUD_AUTH_EXPIRED');
                    if(auth.state==='exhausted') fail('CLOUD_QUOTA_EXHAUSTED');
                    if('modelLimited' in auth && auth.modelLimited && !auth.models.includes(kind==='image'?gatewaySnapshot.imageModel:gatewaySnapshot.videoModel)) fail('MEDIA_MODEL_UNAVAILABLE');
                }
                if (this.state(p.id).jobs.some(j => j.slot === slot && j.kind === kind && ['waiting', 'unknown', 'running'].includes(j.status)))
                    fail('AIAI_PENDING');
            }
            if (paid && (this.configuring || JSON.stringify(gatewaySnapshot) !== JSON.stringify(await this.config()))) fail('CONFLICT');
            // Recheck after asynchronous credential lookup, before persisting the paid request.
            if (this.active.size)
                fail('BUSY');
            const fresh = this.project(d);
            this.current(fresh, d);
            const state = this.state(p.id);
            if (state.jobs.some(j => j.id === id))
                return { id };
            let firstFrame: string | undefined;
            if (kind === 'video' && d.firstFrameAssetId !== undefined) {
                // Re-read after the asynchronous credential lookup: the frame must still belong to this shot's current content.
                const source = state.assets.find(a => a.id === text(d.firstFrameAssetId, 80, true));
                if (!source || source.kind !== 'image' || source.slot !== slot || !assetCurrent(fresh, source)) fail('MEDIA_STALE');
                firstFrame = source.id;
            }
            const generationPrompt = paid ? [isVideoFormat(p.format) ? `Style: ${p.storyboards!.at(-1)!.style}. Continuity: ${p.storyboards!.at(-1)!.continuity}` : `Editorial theme: ${p.layouts!.at(-1)!.theme}`, text(d.prompt, 3000, true)].join('\n') : '';
            const j: MediaJob = { id, ...(chapterId?{chapterId}:{}), inputDigest, kind: kind as MediaJob['kind'], status: 'running', slot, key: contentKey(p), prompt: generationPrompt, taskId: null, error: '', created: new Date().toISOString(), assets: [], ...(paid ? { config: gatewaySnapshot, generation: generation! } : {}), ...(firstFrame ? { firstFrame } : {}) };
            state.jobs.push(j);
            this.save(p.id, state);
            this.launch(p, j, false);
            return { id };
        }
        return fail('UNKNOWN_ACTION');
    }
    async stream(request: Request): Promise<Response> {
        const q=new URL(request.url).searchParams, d=Object.fromEntries(q), p=this.project(d), s=this.state(p.id), a=s.assets.find(x=>x.id===d.assetId);
        if(!a) fail('NOT_FOUND');
        const download=q.get('download')==='1';
        if(download){this.current(p,d);if(!reviewed(p))fail('REVIEW_REQUIRED');if(!assetCurrent(p,a) || a.kind==='render' && a.recipe!==this.recipe(p,s,a.chapterId))fail('MEDIA_STALE');}
        let filename=`${a.id}.${a.kind==='image'?'png':a.kind==='audio'?'m4a':'mp4'}`;
        if(download&&d.publicationId){const pub=requirePublication(p);if(pub.id!==d.publicationId)fail('PUBLICATION_REQUIRED');const pkg=await this.call('media.release.package',d) as {files:{assetId:string;filename:string}[]};const file=pkg.files.find(f=>f.assetId===a.id);if(!file)fail('MEDIA_STALE');filename=file.filename;}
        return streamMedia(request,this.path(p,a),a.mime,filename,download);
    }
    private async renderAsset(p:Project,file:string,j:MediaJob,recipe:string,chapters:NonNullable<MediaAsset['chapters']>):Promise<MediaAsset> {
        const info=await probe(file,p.format==='youtube-video'?1801:661), bytes=(await stat(file)).size;
        if(!info.video || !info.audio || bytes>2*1024*1024*1024)fail('MEDIA_LIMIT');
        const a:MediaAsset={id:randomUUID(),kind:'render',slot:'render',origin:'ffmpeg',prompt:'',key:j.key,recipe,...(j.chapterId?{chapterId:j.chapterId}:{}),chapters,bytes,mime:'video/mp4',duration:info.duration,created:new Date().toISOString()};
        await copyFile(file,this.path(p,a));await chmod(this.path(p,a),0o600);
        try {const s=this.state(p.id);if(s.assets.length>=(p.format==='youtube-video'?2000:400))fail('LIMIT');s.assets.push(a);this.save(p.id,s);return a;}
        catch(e){await rm(this.path(p,a),{force:true});throw e;}
    }
    private libraryPath(identityId: string, id: string): string { return join(this.root, 'library', identityId, id); }
    private libraryItems(identityId: string): LibraryAsset[] {
        return this.store.db.prepare('SELECT document FROM production_library WHERE identity_id=? ORDER BY rowid DESC').all(identityId).map(row => JSON.parse(row.document as string) as LibraryAsset);
    }
    private async library(method: string, p: Project, d: RequestData): Promise<unknown> {
        if (method === 'media.library.list') return this.libraryItems(p.identityId);
        if (method === 'media.library.preview') {
            const item = this.libraryItems(p.identityId).find(a => a.id === d.libraryId); if (!item) fail('NOT_FOUND');
            return { mime: item.mime, base64: (await readFile(this.libraryPath(p.identityId, item.id))).toString('base64') };
        }
        if (method === 'media.library.import' || method === 'media.library.save') {
            if (this.libraryItems(p.identityId).length >= 200) fail('LIMIT');
            const kind = d.kind; if (kind !== 'music' && kind !== 'logo') fail('INVALID_INPUT');
            const name = text(d.name, 100, true);
            let source: MediaAsset;
            if (method === 'media.library.save') {
                const a = this.state(p.id).assets.find(a => a.id === d.assetId);
                if (!a || (kind === 'music' ? a.kind !== 'audio' || a.slot !== 'music' : a.kind !== 'image')) fail('INVALID_MEDIA');
                source = a;
            } else {
                const encoded = text(d.base64, 45 * 1024 * 1024, true);
                if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) fail('INVALID_MEDIA');
                const buffer = Buffer.from(encoded, 'base64'); if (buffer.length > 32 * 1024 * 1024) fail('MEDIA_LIMIT');
                source = await this.asset(p, buffer, kind === 'music' ? 'audio' : 'image', kind, 'library-import', '', contentKey(p));
            }
            const bytes = await readFile(this.path(p, source));
            // Deduplicate normalized content within this creator's library.
            const digest = createHash('sha256').update(bytes).digest('hex');
            for (const row of this.store.db.prepare('SELECT document FROM production_library WHERE identity_id=?').all(p.identityId)) {
                const item = JSON.parse(row.document as string) as LibraryAsset & { digest: string };
                if (item.kind === kind && item.digest === digest) return { id: item.id };
            }
            const id = randomUUID(), item = { id, kind, name, mime: source.mime, bytes: bytes.length, duration: source.duration, created: new Date().toISOString(), digest };
            await mkdir(join(this.root, 'library', p.identityId), { recursive: true, mode: 0o700 });
            await writeFile(this.libraryPath(p.identityId, id), bytes, { mode: 0o600 });
            if (this.disposed) { await rm(this.libraryPath(p.identityId, id), { force: true }); fail('UNAVAILABLE'); }
            this.store.db.prepare('INSERT INTO production_library VALUES (?,?,?)').run(id, p.identityId, JSON.stringify(item));
            return { id };
        }
        if (method === 'media.library.use') {
            this.current(p, d); if (!isVideoFormat(p.format)) fail('VIDEO_ONLY');
            const before = this.state(p.id); if (d.version !== before.version) fail('CONFLICT');
            const item = this.libraryItems(p.identityId).find(a => a.id === d.libraryId); if (!item) fail('NOT_FOUND');
            const source = await this.asset(p, await readFile(this.libraryPath(p.identityId, item.id)), item.kind === 'music' ? 'audio' : 'image', item.kind, 'library', item.name, contentKey(p));
            const latest = this.project(d); this.current(latest, d);
            const state = this.state(p.id); if (state.version !== before.version + 1) fail('CONFLICT');
            if (item.kind === 'music') state.music = source.id;
            else state.logo = { assetId: source.id, position: 'bottom-right', width: .15, opacity: 1 };
            this.save(p.id, state); return { saved: true };
        }
        return fail('INVALID_INPUT');
    }
    private update(p: Project, id: string, patch: Partial<MediaJob>): void { const s = this.state(p.id), j = s.jobs.find(j => j.id === id); if (j) {
        Object.assign(j, patch);
        this.save(p.id, s);
    } }
    private async asset(p:Project,buffer:Buffer,kind:MediaAsset['kind'],slot:string,origin:string,prompt:string,key:string,recipe?:string):Promise<MediaAsset> {
        const a=await this.normalizedAsset(join(this.root,p.id),buffer,kind,slot,origin,prompt,key,recipe);
        try {const state=this.state(p.id);if(state.assets.length>=(p.format==='youtube-video'?2000:400))fail('LIMIT');state.assets.push(a);this.save(p.id,state);return a;}
        catch(e){await rm(this.path(p,a),{force:true});throw e;}
    }
    private async normalizedAsset(dir: string, buffer: Buffer, kind: MediaAsset['kind'], slot: string, origin: string, prompt: string, key: string, recipe?: string): Promise<MediaAsset> {
        if (buffer.length < 16)
            fail('INVALID_MEDIA');
        if (buffer.length > 100 * 1024 * 1024)
            fail('MEDIA_LIMIT');
        const id = randomUUID();
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const file = join(dir, id);
        let mime = '', duration = 0;
        if (kind === 'image') {
            if (!(buffer[0] === 137 && buffer.toString('ascii', 1, 4) === 'PNG') && !(buffer[0] === 255 && buffer[1] === 216) && buffer.toString('ascii', 0, 4) !== 'RIFF')
                fail('INVALID_MEDIA');
            buffer = await sharp(buffer, { limitInputPixels: 20000000 }).rotate().png().toBuffer();
            mime = 'image/png';
        }
        if (kind !== 'image' && !['ftyp', 'RIFF', 'FORM', 'OggS', 'fLaC'].includes(buffer.toString('ascii', 4, 8)) && !['RIFF', 'FORM', 'OggS', 'fLaC'].includes(buffer.toString('ascii', 0, 4)) && buffer.toString('ascii', 0, 3) !== 'ID3' && buffer[0] !== 255 && buffer.readUInt32BE(0) !== 0x1a45dfa3)
            fail('INVALID_MEDIA');
        await writeFile(file, buffer, { mode: 0o600 });
        try {
            if (kind === 'audio' && origin !== 'system-tts' && origin !== 'library' && origin !== 'episode-library') {
                const normalized=file+'.m4a';
                try {
                    await command('ffmpeg',['-hide_banner','-loglevel','error','-y','-protocol_whitelist','file,pipe','-i',file,'-vn','-map','0:a:0','-t','661','-c:a','aac','-b:a','192k','-movflags','+faststart',normalized]);
                    buffer=await readFile(normalized);if(buffer.length>100*1024*1024)fail('MEDIA_LIMIT');
                    await writeFile(file,buffer,{mode:0o600});
                } finally { await rm(normalized,{force:true}); }
            }
            if (kind !== 'image') {
                const info = await probe(file);
                if (kind === 'audio' && !info.audio || kind !== 'audio' && !info.video)
                    fail('INVALID_MEDIA');
                duration = info.duration;
                mime = kind === 'audio' ? 'audio/mp4' : 'video/mp4';
                if (kind === 'audio' && buffer.toString('ascii', 0, 4) === 'FORM')
                    mime = 'audio/aiff';
                if (kind === 'audio' && buffer.toString('ascii', 0, 4) === 'RIFF')
                    mime = 'audio/wav';
                if (kind === 'audio' && (buffer.toString('ascii', 0, 3) === 'ID3' || buffer[0] === 255))
                    mime = 'audio/mpeg';
            }
            const a: MediaAsset = { id, kind, slot, origin, prompt, key, bytes: buffer.length, mime, duration, created: new Date().toISOString(), ...(recipe ? { recipe } : {}) };
            return a;
        }
        catch (e) {
            await rm(file, { force: true });
            throw e;
        }
    }
    private launch(p: Project, j: MediaJob, resume: boolean): void { const c = new AbortController(); this.active.set(j.id, c); const task = this.queue.add({ id: j.id, run: signal => { signal.addEventListener('abort', () => c.abort(signal.reason), { once: true }); return this.run(p, j, c.signal, resume); } }).finally(() => { this.active.delete(j.id); this.tasks.delete(task); }); this.tasks.add(task); }
    private async run(p: Project, j: MediaJob, signal: AbortSignal, resume: boolean): Promise<void> {
        const created: string[] = [];
        const work = join(this.root, p.id, `work-${randomUUID()}`);
        try {
            await mkdir(work, { recursive: true, mode: 0o700 });
            if (j.kind === 'image' || j.kind === 'video') {
                const apiKey = await this.credentials.read(j.config?.credentialId);
                if (!apiKey)
                    fail('AIAI_KEY_REQUIRED');
                signal.throwIfAborted();
                const model = j.kind === 'image' ? j.config!.imageModel : j.config!.videoModel, protocol = j.config!.protocol ?? 'aiai-v1';
                const family = adapterFor(resolveModel(this.catalog.current(), protocol, j.kind, model).family);
                const options = { apiKey, baseUrl: j.config!.baseUrl, signal, ...(j.config?.mode === 'cloud' ? {fetch:this.cloudTransport(j.config.originAddress)} : {}), ...(j.kind === 'image' && protocol === 'openai-media-v1' ? {timeoutMs:180000} : {}) };
                const firstFrame = j.firstFrame ? await referenceDataUrl(join(this.root, p.id, j.firstFrame), signal) : undefined;
                let result: GenerationTaskSnapshot;
                if (resume)
                    result = await family.poll(j.taskId!, { ...options, model });
                else
                    result = await family.start({ kind: j.kind, model, prompt: j.prompt, spec: j.generation ?? {aspectRatio: p.storyboards?.at(-1)?.aspectRatio ?? '1:1', resolution: j.kind === 'video' ? '720p' : '1024x1024', ...(j.kind === 'video' ? { durationSeconds: 5 } : {})}, ...(firstFrame === undefined ? {} : { firstFrame }) }, options);
                for (let attempt = 0;; attempt++) {
                    if (result.taskId) {
                        j.taskId = result.taskId;
                        this.update(p, j.id, { taskId: j.taskId });
                    }
                    if (result.status === 'succeeded') {
                        if (!result.outputs.length)
                            fail('EMPTY_OUTPUT');
                        for (const output of result.outputs.slice(0, 4)) {
                            signal.throwIfAborted();
                            const buffer = output.contentTaskId ? await downloadGatewayVideo(j.config!.baseUrl, output.contentTaskId, apiKey, signal, options.fetch) : output.dataBase64 ? Buffer.from(output.dataBase64, 'base64') : output.url ? await downloadMedia(output.url, signal) : fail('EMPTY_OUTPUT');
                            created.push((await this.asset(p, buffer, j.kind, j.slot, 'gateway', j.prompt, j.key)).id);
                        }
                        break;
                    }
                    if (result.status === 'failed')
                        fail('AIAI_GENERATION_FAILED');
                    if (!j.taskId)
                        fail('AIAI_TASK_UNKNOWN');
                    if (attempt >= 120) {
                        this.update(p, j.id, { status: 'waiting', error: 'AIAI_WAITING' });
                        return;
                    }
                    await new Promise<void>((resolve, reject) => { const cancel = () => { clearTimeout(timer); reject(new Error('CANCELLED')); }; const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, 5000); signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted)
                        cancel(); });
                    result = await family.poll(j.taskId, { ...options, model });
                }
            }
            else if (j.kind === 'cards') {
                for (const slot of mediaSlots(p).filter(s=>!j.chapterId || p.storyboards?.at(-1)?.shots.find(x=>x.id===s.id)?.chapterId===j.chapterId)) {
                    signal.throwIfAborted();
                    const board = p.storyboards?.at(-1), ratio = board?.aspectRatio ?? '1:1';
                    const [w, h] = ratio === '16:9' ? [1280, 720] : ratio === '9:16' ? [720, 1280] : [1080, 1080];
                    created.push((await this.asset(p, await card(slot.title, slot.body, p.layouts?.at(-1)?.theme ?? board?.style ?? 'editorial', w, h, videoTemplate(board?.template)), 'image', slot.id, 'local-template', slot.prompt, j.key)).id);
                }
            }
            else if (j.kind === 'voice') {
                const slot = mediaSlots(p).find(s => s.id === j.slot)!;
                const file = join(work, 'voice.aiff');
                await narrate(slot.body, file, signal);
                const encoded = join(work, 'voice.m4a');
                await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-c:a', 'aac', '-b:a', '128k', encoded], signal);
                created.push((await this.asset(p, await readFile(encoded), 'audio', slot.id, 'system-tts', slot.body, j.key)).id);
            }
            else {
                const s = this.state(p.id);
                for (const slot of mediaSlots(p).filter(x=>!j.chapterId || p.storyboards?.at(-1)?.shots.find(y=>y.id===x.id)?.chapterId===j.chapterId)) { const b=s.bindings[slot.id]??{};
                    for (const id of [b.visual, b.voice])
                        if (id && !assetCurrent(p,s.assets.find(a => a.id === id)))
                            fail('MEDIA_STALE');
                }
                const result = await renderVideo(p, s, work, a => this.path(p, a), signal,{...(j.chapterId?{chapterId:j.chapterId}:{}),cacheDir:join(this.root,p.id,'render-cache'),progress:(completed,total,cached)=>this.update(p,j.id,{progress:{completed,total,cached}})});
                const a = await this.renderAsset(p,result.file,j,this.recipe(p,s,j.chapterId),result.chapters);
                await writeFile(this.path(p, a) + '.srt', result.srt, { mode: 0o600 });
                created.push(a.id);
            }
            signal.throwIfAborted();
            this.update(p, j.id, { status: 'completed', assets: created, error: '' });
        }
        catch (e) {
            if (!this.disposed) {
                const remote = j.kind === 'image' || j.kind === 'video';
                const status = e instanceof StudioError && e.message === 'AIAI_GENERATION_FAILED' ? 'failed' : remote && j.taskId ? 'waiting' : remote && ((e instanceof GenerationProviderTransportError && e.submissionOutcome === 'unknown') || e instanceof StudioError && e.message === 'AIAI_TASK_UNKNOWN') ? 'unknown' : signal.aborted ? 'cancelled' : 'failed';
                const accountBalanceRejected = !j.taskId && j.config?.authorization === 'account' &&
                    e instanceof GenerationProviderTransportError && e.insufficientWallet;
                const error = signal.aborted ? 'CANCELLED' : accountBalanceRejected ? 'accountMediaExhausted'
                    : e instanceof StudioError ? e.message : e instanceof GenerationProviderTransportError ? e.code : 'MEDIA_FAILED';
                this.update(p, j.id, { status, assets: created, error });
            }
        }
        finally {
            await rm(work, { recursive: true, force: true }).catch(() => { });
        }
    }
    async idle(): Promise<void> { await Promise.all([...this.tasks]); }
    dispose(): void { this.disposed = true; this.queue.dispose(); for (const c of this.active.values())
        c.abort(); }
}

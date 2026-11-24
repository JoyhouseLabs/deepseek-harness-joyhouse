import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fail, text, isVideoFormat } from './contracts.ts';
import type { Project, RequestData } from './contracts.ts';
import type { CreatorStore } from './store.ts';
import type { MediaAsset } from './media-types.ts';
import { contentKey, mediaSlots, assetCurrent } from './media-types.ts';
export interface EpisodeAsset {source?:{projectId:string;assetId:string;origin:string};id:string;name:string;note:string;redacted:boolean;kind:'image'|'video'|'audio';mime:string;bytes:number;duration:number;created:string}
type Normalize=(dir:string,buffer:Buffer,kind:MediaAsset['kind'],slot:string,origin:string,prompt:string,key:string)=>Promise<MediaAsset>;
type Adopt=(p:Project,buffer:Buffer,kind:MediaAsset['kind'],slot:string,origin:string,prompt:string,key:string)=>Promise<MediaAsset>;
type Source=(p:Project,id:unknown)=>{asset:MediaAsset;file:string};
export class EpisodeMedia {
    private store:CreatorStore;private root:string;private normalize:Normalize;private adopt:Adopt;private source:Source;
    private pending=new Set<string>();
    constructor(store:CreatorStore,root:string,normalize:Normalize,adopt:Adopt,source:Source) {
        this.store=store;this.root=root;this.normalize=normalize;this.adopt=adopt;this.source=source;
        store.db.exec('CREATE TABLE IF NOT EXISTS episode_media(id TEXT PRIMARY KEY,scope TEXT NOT NULL,document TEXT NOT NULL)');
    }
    private scope(d:RequestData) {
        const s=this.store.read().series?.find(s=>s.id===d.seriesId&&s.identityId===d.identityId);
        const season=s?.revisions.flatMap(r=>r.seasons).find(s=>s.id===d.seasonId&&s.episodes.some(e=>e.id===d.episodeId));
        const e=season?.episodes.find(e=>e.id===d.episodeId);if(!s||!season||!e)fail('NOT_FOUND');
        return {key:JSON.stringify([s.identityId,s.id,season.id,e.id]),dir:join(this.root,s.id,season.id,e.id)};
    }
    async call(method:string,d:RequestData):Promise<unknown> {
        const scope=this.scope(d);
        const list=()=>this.store.db.prepare('SELECT document FROM episode_media WHERE scope=? ORDER BY rowid DESC').all(scope.key).map(r=>JSON.parse(r.document as string) as EpisodeAsset);
        if(method==='media.episode.list')return list();
        if(method==='media.episode.preview') {const a=list().find(a=>a.id===d.assetId);if(!a)fail('NOT_FOUND');return {mime:a.mime,base64:(await readFile(join(scope.dir,a.id))).toString('base64')};}
        if(this.pending.has(scope.key))fail('BUSY');this.pending.add(scope.key);
        try {
            if(method==='media.episode.import'||method==='media.episode.save') {
                if(list().length>=100)fail('LIMIT');
                let bytes:Buffer,kind:EpisodeAsset['kind'];
                const savedSource=()=>{const p=this.store.read().projects.find(p=>p.id===d.projectId&&p.identityId===d.identityId);if(!p||!p.series||p.series.seriesId!==d.seriesId||p.series.seasonId!==d.seasonId||p.series.episodeId!==d.episodeId)fail('NOT_FOUND');if(d.key!==contentKey(p))fail('MEDIA_STALE');const a=this.source(p,d.assetId);if(a.asset.kind==='render'||!assetCurrent(p,a.asset))fail('MEDIA_STALE');return a;};
                if(method==='media.episode.save'){const a=savedSource();bytes=await readFile(a.file);kind=a.asset.kind as EpisodeAsset['kind'];savedSource();}
                else {if(!['image','video','audio'].includes(d.kind as string))fail('INVALID_MEDIA');const encoded=text(d.base64,45*1024*1024,true);if(!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))fail('INVALID_MEDIA');bytes=Buffer.from(encoded,'base64');if(bytes.length>32*1024*1024)fail('MEDIA_LIMIT');kind=d.kind as EpisodeAsset['kind'];}
                const name=text(d.name,100,true),note=text(d.note,1000);
                const a=await this.normalize(scope.dir,bytes,kind,'episode',method==='media.episode.save'?'episode-library':'episode-import',name,'');
                try {this.scope(d);if(method==='media.episode.save')savedSource();const item:EpisodeAsset={...(method==='media.episode.save'?{source:{projectId:text(d.projectId,80,true),assetId:text(d.assetId,80,true),origin:savedSource().asset.origin}}:{}),id:a.id,name,note,redacted:d.redacted===true,kind,mime:a.mime,bytes:a.bytes,duration:a.duration,created:a.created};this.store.db.prepare('INSERT INTO episode_media VALUES(?,?,?)').run(a.id,scope.key,JSON.stringify(item));return {id:a.id};}
                catch(e){await rm(join(scope.dir,a.id),{force:true});throw e;}
            }
            if(method==='media.episode.reuse') {
                const a=list().find(a=>a.id===d.assetId);if(!a)fail('NOT_FOUND');
                const project=()=>{const p=this.store.read().projects.find(p=>p.id===d.projectId&&p.identityId===d.identityId);if(!p||!p.series||p.series.seriesId!==d.seriesId||p.series.seasonId!==d.seasonId||p.series.episodeId!==d.episodeId)fail('NOT_FOUND');if(d.key!==contentKey(p)||!mediaSlots(p).some(s=>s.id===d.slot))fail('MEDIA_STALE');if(!isVideoFormat(p.format)&&a.kind!=='image')fail('INVALID_MEDIA');return p;};
                project();const bytes=await readFile(join(scope.dir,a.id));const p=project();
                const copy=await this.adopt(p,bytes,a.kind,text(d.slot,80,true),'episode-library',a.name,contentKey(p));
                return {id:copy.id};
            }
            return fail('UNKNOWN_ACTION');
        } finally {this.pending.delete(scope.key);}
    }
}

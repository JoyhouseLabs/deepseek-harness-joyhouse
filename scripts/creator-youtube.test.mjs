import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile,open,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts';
import {CreatorService} from '../packages/joyhouse-dsh-creator/src/service.ts';
import {ProductionService} from '../packages/joyhouse-dsh-creator/src/media.ts';
import {storyboard,storyboardComplete,parseChapterStoryboard,productionPackage} from '../packages/joyhouse-dsh-creator/src/storyboard.ts';
import {assetCurrent,contentKey} from '../packages/joyhouse-dsh-creator/src/media-types.ts';
import {streamMedia} from '../packages/joyhouse-dsh-creator/src/media-stream.ts';
import {command,probe} from '../packages/joyhouse-dsh-creator/src/render.ts';
const shot=(id,chapterId,seconds=1)=>({id,chapterId,title:'测试',durationSeconds:seconds,narration:'已核实的事实',visual:'示意图',subtitle:'清楚的字幕',prompt:'Diagram, no text',sourceIds:[]});
const board=()=>({aspectRatio:'16:9',fps:24,style:'news-explainer',continuity:'Blue',musicDirection:'Quiet',chapters:[{id:'c1',title:'背景',script:'本章证据',targetSeconds:450},{id:'c2',title:'分析',script:'本章分析',targetSeconds:450}],publication:{title:'长视频测试',description:'明确区分事实与观点',tags:'AI,科技',thumbnailText:'AI 趋势'},shots:[shot('s1','c1'),shot('s2','c2')]});
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'creator-youtube-')),store=new CreatorStore(':memory:');
 const media=new ProductionService(store,root,{read:async()=>undefined,write:async()=>{}});
 t.after(async()=>{media.dispose();await media.idle();store.close();await rm(root,{recursive:true,force:true});});
 const mutate=(method,d)=>store.mutate(method,{...d,version:store.read().version,operationId:randomUUID()});
 const identityId=mutate('identity.save',{profile:{name:'Test',platform:'YouTube',positioning:'专业',audience:'读者',tone:'专业',boundaries:'真实',style:''}}).id;
 const topicId=mutate('topic.add',{identityId,title:'AI 趋势',brief:'已核实资料'}).id;
 const projectId=mutate('project.create',{identityId,topicId,format:'youtube-video',referenceIds:[]}).id;
 const p=()=>store.read().projects.find(p=>p.id===projectId);
 mutate('project.plan',{identityId,id:projectId,basePlan:null,research:'核实记录',outline:'背景→分析'});
 mutate('project.save',{identityId,id:projectId,baseRevision:null,content:'15分钟，分章解释。'});
 const bases=()=>({identityId,id:projectId,basePlan:p().plans.at(-1).id,baseRevision:p().revisions.at(-1).id,baseStoryboard:p().storyboards?.at(-1)?.id??null});
 const save=b=>mutate('project.storyboard',{...bases(),storyboard:b});
 const scope=()=>({identityId,projectId,key:contentKey(p())});
 const call=(m,d={})=>media.call(m,{...scope(),...d});
 const start=async(kind,d={})=>{const {id}=await call('media.start',{kind,...d,operationId:randomUUID()});await media.idle();return media.state(projectId).jobs.find(j=>j.id===id);};
 const bind=a=>call('media.bind',{assetId:a.id,slot:a.slot,role:'visual',version:media.state(projectId).version});
 const review=()=>mutate('project.review',{...bases(),checks:{facts:true,sources:true,voice:true},note:''});
 return{root,store,media,mutate,p,bases,save,scope,call,start,bind,review,identityId,projectId};
}
test('YouTube accepts 30 minutes, preserves short limits, validates chapters and blocks incomplete reviews',async t=>{
 const f=await fixture(t),b=board();b.chapters[0].targetSeconds=600;b.chapters[1].targetSeconds=600;
 b.shots=Array.from({length:30},(_,i)=>shot('s'+i,i<15?'c1':'c2',60));
 assert.equal(storyboard(b,f.p()).shots.length,30);
 assert.throws(()=>storyboard({...b,shots:[...b.shots,shot('overflow','c2',1)]},f.p()),/INVALID_STORYBOARD/);
 assert.throws(()=>storyboard({...b,shots:[b.shots[29],b.shots[0]]},f.p()),/CHAPTER_ORDER/);
 assert.throws(()=>storyboard({...b,aspectRatio:'9:16'},f.p()),/INVALID_STORYBOARD/);
 assert.throws(()=>storyboard(b,{...f.p(),format:'video-script'}),/INVALID_STORYBOARD/);
 f.save({...board(),shots:[]});assert.equal(storyboardComplete(f.p()),false);assert.throws(f.review,/STORYBOARD_REQUIRED/);
 await assert.rejects(f.start('render'),/MEDIA_STALE|CHAPTER_INCOMPLETE/);
 f.save(b);assert.equal(storyboardComplete(f.p()),true);f.review();
 const plan=JSON.parse(productionPackage(f.p()).json);assert.equal(plan.chapters[1].fromFrame,900*24);assert.equal(plan.publication.title,b.publication.title);
});
test('chapter AI candidates replace only one chapter, reject stale adoption and bound model input',async t=>{
 const f=await fixture(t);f.save(board());
 const result=JSON.stringify({shots:[shot('ignored','ignored',25)]});
 const service=new CreatorService(f.store,{models:async()=>[{provider:'test',model:'test'}],async *stream(){yield {type:'text-delta',text:result};yield {type:'finish',reason:{kind:'stop'}};}});
 const start=async()=>{const job=await service.call('job.start',{...f.scope(),version:f.store.read().version,operationId:randomUUID(),kind:'storyboard',chapterId:'c1',brief:'修改本章',provider:'test',model:'test',consent:true});await service.idle();return job.id;};
 const id=await start(),job=f.store.read().jobs.find(j=>j.id===id);assert.equal(job.status,'completed',job.error);assert.equal(job.chapterId,'c1');assert.match(job.prompt,/仅为指定章节/);assert.doesNotMatch(job.prompt,/本章分析/);
 const oldSecond=f.p().storyboards.at(-1).shots[1];f.mutate('job.adopt',{identityId:f.identityId,id});
 assert.deepEqual(f.p().storyboards.at(-1).shots[1],oldSecond);assert.equal(f.p().storyboards.at(-1).shots[0].id,'c1-shot-1');
 const stale=await start();f.save({...f.p().storyboards.at(-1),continuity:'changed'});assert.throws(()=>f.mutate('job.adopt',{identityId:f.identityId,id:stale}),/STORYBOARD_CONFLICT/);
 assert.throws(()=>parseChapterStoryboard(result,f.p(),'missing'),/CHAPTER_REQUIRED/);
});
test('changing one chapter keeps unchanged shot assets usable and invalidates only changed content',async t=>{
 const f=await fixture(t);f.save(board());const job=await f.start('cards');assert.equal(job.status,'completed',job.error);
 const assets=f.media.state(f.projectId).assets;f.save({...board(),shots:[{...board().shots[0],prompt:'New picture'},board().shots[1]]});
 assert.equal(assetCurrent(f.p(),assets[0]),false);assert.equal(assetCurrent(f.p(),assets[1]),true);
 await assert.rejects(f.bind(assets[0]),/MEDIA_STALE/);await f.bind(assets[1]);
 f.save({...f.p().storyboards.at(-1),continuity:'A different design'});assert.equal(assetCurrent(f.p(),assets[1]),false);
});
test('real 1080p chapter preview, full render, cache reuse, timeline publication, streaming and review guards',async t=>{
 const f=await fixture(t);f.save(board());const cards=await f.start('cards');assert.equal(cards.status,'completed',cards.error);
 await f.bind(f.media.state(f.projectId).assets[0]);
 const chapter=await f.start('render',{chapterId:'c1'});assert.equal(chapter.status,'completed',chapter.error);assert.equal(chapter.progress.completed,1);
 const chapterAsset=f.media.state(f.projectId).assets.find(a=>a.id===chapter.assets[0]);assert.equal(chapterAsset.chapterId,'c1');
 const beforeJobs=f.media.state(f.projectId).jobs.length;await assert.rejects(f.start('render'),/VISUAL_REQUIRED/);assert.equal(f.media.state(f.projectId).jobs.length,beforeJobs);
 await f.bind(f.media.state(f.projectId).assets.find(a=>a.slot==='s2'));
 const full=await f.start('render');assert.equal(full.status,'completed',full.error);assert.equal(full.progress.cached,1);
 const a=f.media.state(f.projectId).assets.find(a=>a.id===full.assets[0]);assert.deepEqual(a.chapters.map(c=>c.seconds),[0,1]);assert.ok(Math.abs(a.duration-2)<.15);
 const info=JSON.parse(await command('ffprobe',['-v','error','-show_streams','-of','json',f.media.path(f.p(),a)]));assert.equal(info.streams[0].width,1920);assert.equal(info.streams[0].height,1080);
 const url=()=>new URL('http://localhost/api/joyhouse-creator/media?'+new URLSearchParams({...f.scope(),assetId:a.id}));
 const preview=await f.media.stream(new Request(url(),{headers:{Range:'bytes=0-31'}}));assert.equal(preview.status,206);assert.equal((await preview.arrayBuffer()).byteLength,32);
 const download=url();download.searchParams.set('download','1');await assert.rejects(f.media.stream(new Request(download)),/REVIEW_REQUIRED/);
 await assert.rejects(f.call('media.publication',{assetId:a.id}),/REVIEW_REQUIRED/);f.review();
 const meta=await f.call('media.publication',{assetId:a.id});assert.match(meta.description,/00:00 背景\n00:01 分析/);assert.equal(meta.status,'local-export-not-published');
 const exported=await f.media.stream(new Request(download,{method:'HEAD'}));assert.match(exported.headers.get('content-disposition'),/attachment/);assert.equal(Number(exported.headers.get('content-length')),a.bytes);
 assert.equal((await f.call('media.thumbnail')).mime,'image/png');
 const repeat=await f.start('render');assert.equal(repeat.status,'completed',repeat.error);assert.equal(repeat.progress.cached,2);
 const foreign=url();foreign.searchParams.set('identityId','foreign');await assert.rejects(f.media.stream(new Request(foreign)),/NOT_FOUND/);
 await f.call('media.music',{volume:.2,version:f.media.state(f.projectId).version});await assert.rejects(f.media.stream(new Request(download)),/MEDIA_STALE/);
});
test('large media uses bounded range reads with suffix, HEAD and invalid-range handling',async t=>{
 const root=await mkdtemp(join(tmpdir(),'creator-stream-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=join(root,'large.mp4'),handle=await open(file,'w');await handle.truncate(150*1024*1024);await handle.write(Buffer.from('tail'),0,4,150*1024*1024-4);await handle.close();
 const get=(range,method='GET')=>streamMedia(new Request('http://localhost/media',{method,headers:range?{Range:range}:{}}),file,'video/mp4','video.mp4',true);
 const r=await get('bytes=-4');assert.equal(r.status,206);assert.equal(await r.text(),'tail');
 assert.equal((await get('bytes=999999999-')).status,416);assert.equal((await get('bytes=0-1,4-5')).status,416);assert.equal((await get('bytes=-0')).status,416);
 const h=await get(undefined,'HEAD');assert.equal(Number(h.headers.get('content-length')),150*1024*1024);assert.equal(h.body,null);
});
// Explicit slow qualification, separate from the fast regression suite.
if(process.env.CREATOR_LONG_QUALIFY==='1') test('real 30-minute 1080p full render qualification',{timeout:600000},async t=>{
 const f=await fixture(t),b=board();b.shots=Array.from({length:30},(_,i)=>shot('long-'+i,i<15?'c1':'c2',60));
 f.save(b);const cards=await f.start('cards');assert.equal(cards.status,'completed',cards.error);
 for(const a of f.media.state(f.projectId).assets)await f.bind(a);
 const logoSource=f.media.state(f.projectId).assets[0];
 const logo=await f.call('media.library.import',{kind:'logo',name:'Synthetic logo',base64:(await readFile(f.media.path(f.p(),logoSource))).toString('base64')});
 await f.call('media.library.use',{libraryId:logo.id,version:f.media.state(f.projectId).version});
 const musicFile=join(f.root,'test-music.wav');await command('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i','sine=frequency=220:duration=4',musicFile]);
 const music=await f.call('media.import',{kind:'audio',slot:'music',base64:(await readFile(musicFile)).toString('base64')});
 await f.call('media.bind',{assetId:music.id,role:'music',version:f.media.state(f.projectId).version});
 const start=Date.now(),job=await f.start('render');assert.equal(job.status,'completed',job.error);
 const a=f.media.state(f.projectId).assets.find(a=>a.id===job.assets[0]);assert.ok(Math.abs(a.duration-1800)<.15);assert.deepEqual(a.chapters.map(c=>c.seconds),[0,900]);
 f.review();const meta=await f.call('media.publication',{assetId:a.id});assert.match(meta.description,/15:00 分析/);
 console.log(JSON.stringify({qualification:'youtube-30-min',duration:a.duration,bytes:a.bytes,elapsedSeconds:Math.round((Date.now()-start)/1000),segments:job.progress.total,music:true,logo:true}));
});

test('render preflight rejects voice-expanded duration and empty chapters before launching work',async t=>{
 const {renderReadiness}=await import('../packages/joyhouse-dsh-creator/src/render-readiness.ts');
 const f=await fixture(t),b=board();b.shots=[shot('s1','c1'),shot('s2','c1'),shot('s3','c2'),shot('s4','c2')];f.save(b);
 const state={version:0,jobs:[],assets:[],bindings:{},music:null,volume:.12};
 for(const s of b.shots){const key=contentKey(f.p());state.assets.push({id:s.id+'v',slot:s.id,kind:'image',key},{id:s.id+'a',slot:s.id,kind:'audio',duration:600,key});state.bindings[s.id]={visual:s.id+'v',voice:s.id+'a'};}
 assert.equal(renderReadiness(f.p(),state).seconds,2400);assert.equal(renderReadiness(f.p(),state).reason,'VIDEO_DURATION_LIMIT');
 assert.equal(renderReadiness(f.p(),state,'c1').ready,true);
 f.store.db.prepare('INSERT INTO production VALUES (?,?)').run(f.projectId,JSON.stringify(state));
 await assert.rejects(f.start('render'),/VIDEO_DURATION_LIMIT/);assert.equal(f.media.state(f.projectId).jobs.length,0);
 f.save({...b,shots:b.shots.filter(s=>s.chapterId==='c1')});assert.equal(renderReadiness(f.p(),state).reason,'CHAPTER_INCOMPLETE');
 await assert.rejects(f.start('cards',{chapterId:'c2'}),/CHAPTER_INCOMPLETE/);
});

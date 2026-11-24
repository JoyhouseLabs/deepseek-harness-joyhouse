import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts';
import {CreatorService} from '../packages/joyhouse-dsh-creator/src/service.ts';
import {ProductionService} from '../packages/joyhouse-dsh-creator/src/media.ts';
import {decisionSeriesTemplate} from '../packages/joyhouse-dsh-creator/src/series-templates.ts';
import {seriesPlan,seriesChanged,videoMaxSeconds} from '../packages/joyhouse-dsh-creator/src/series.ts';
import {storyboard,storyboardCurrent} from '../packages/joyhouse-dsh-creator/src/storyboard.ts';
import {contentKey} from '../packages/joyhouse-dsh-creator/src/media-types.ts';
import {renderReadiness} from '../packages/joyhouse-dsh-creator/src/render-readiness.ts';
import {prompt} from '../packages/joyhouse-dsh-creator/src/prompts.ts';
const profile={name:'Series demo',platform:'视频号、小红书',positioning:'AI decision research',audience:'Readers',tone:'Professional',boundaries:'No invented experience',style:''};
function fixture(t){
 const store=new CreatorStore(':memory:');t.after(()=>store.close());
 const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()});
 const identityId=mutate('identity.save',{profile}).id;
 const referenceId=mutate('reference.add',{identityId,title:'Original evidence',content:'A verified source',url:'',ownership:'own'}).id;
 const plan=decisionSeriesTemplate();plan.seasons[0].episodes[0].referenceIds=[referenceId];
 const seriesId=mutate('series.save',{identityId,baseRevision:null,plan}).id;
 const series=()=>store.read().series.find(s=>s.id===seriesId),latest=()=>series().revisions.at(-1);
 const save=plan=>mutate('series.save',{identityId,id:seriesId,baseRevision:latest().id,plan});
 const variant=(platform='wechat-channels',episodeId='episode-1')=>mutate('series.variant',{identityId,seriesId,baseSeries:latest().id,seasonId:'season-1',episodeId,platform}).id;
 const project=id=>store.read().projects.find(p=>p.id===id);
 const sync=id=>{const p=project(id);return mutate('series.sync',{identityId,seriesId,id,baseSeries:latest().id,baseRevision:p.revisions.at(-1)?.id??null,basePlan:p.plans.at(-1)?.id??null});};
 return{store,mutate,identityId,referenceId,seriesId,series,latest,save,variant,project,sync};
}
const board=seconds=>({aspectRatio:'9:16',fps:30,style:'news-explainer',continuity:'Diagram',musicDirection:'',shots:seconds.map((durationSeconds,i)=>({id:'s'+i,title:'Scene',durationSeconds,narration:'Known evidence',visual:'Diagram',subtitle:'Evidence',prompt:'Diagram without text',sourceIds:[]}))});
function ready(f,id,b=board([45,45])){
 f.mutate('project.save',{identityId:f.identityId,id,baseRevision:null,content:'Independent editable script'});
 const p=f.project(id);
 const bases={identityId:f.identityId,id,baseRevision:p.revisions.at(-1).id,basePlan:p.plans.at(-1).id,baseStoryboard:null};
 f.mutate('project.storyboard',{...bases,storyboard:b});
 f.mutate('project.review',{...bases,baseStoryboard:f.project(id).storyboards.at(-1).id,checks:{facts:true,sources:true,voice:true},note:''});
}
test('series creates seven editable episodes and distinct, idempotent platform projects without model calls',t=>{
 const f=fixture(t);assert.equal(f.latest().seasons[0].episodes.length,7);
 const a=f.variant(),b=f.variant('xiaohongshu-video');assert.notEqual(a,b);assert.equal(f.variant(),a);assert.equal(f.store.read().projects.length,2);
 const pa=f.project(a),pb=f.project(b);assert.equal(pa.videoPlatform,'wechat-channels');assert.equal(pb.videoPlatform,'xiaohongshu-video');assert.notEqual(pa.plans[0].id,pb.plans[0].id);
 assert.match(pa.plans[0].outline,/判断版/);assert.match(pb.plans[0].outline,/过程版/);assert.equal(pa.references[0].id,f.referenceId);assert.equal(f.store.read().jobs.length,0);
 ready(f,a);assert.equal(f.project(b).revisions.length,0);assert.equal(f.project(b).storyboards,undefined);
 const p=prompt('draft',pb.profile,pb.references,'write',pb);assert.match(p,/120–180 秒/);assert.match(p,/第一版不足/);assert.match(p,/不虚构亲身经历/);assert.match(p,/不是平台算法事实/);
 assert.match(prompt('storyboard',pa.profile,pa.references,'write',pa),/60–90 秒/);
 assert.equal(videoMaxSeconds({format:'video-script'}),600);assert.equal(videoMaxSeconds({format:'video-script'},true),660);assert.equal(videoMaxSeconds({format:'youtube-video'},true),1800);
});
test('series revisions isolate identities and reject stale saves, invalid IDs and foreign references',t=>{
 const f=fixture(t),other=f.mutate('identity.save',{profile:{...profile,name:'Other'}}).id;
 const base=f.latest().id;f.save({...f.latest(),title:'Updated season'});
 assert.throws(()=>f.mutate('series.save',{identityId:f.identityId,id:f.seriesId,baseRevision:base,plan:f.latest()}),/SERIES_CONFLICT/);
 assert.throws(()=>f.mutate('series.variant',{identityId:other,seriesId:f.seriesId,baseSeries:f.latest().id,seasonId:'season-1',episodeId:'episode-1',platform:'wechat-channels'}),/WRONG_IDENTITY/);
 const foreign=f.mutate('reference.add',{identityId:other,title:'Private',content:'Private',url:'',ownership:'own'}).id;
 const plan=decisionSeriesTemplate();plan.seasons[0].episodes[0].referenceIds=[foreign];assert.throws(()=>f.save(plan),/WRONG_IDENTITY/);
 plan.seasons[0].episodes[0].id='__proto__';assert.throws(()=>seriesPlan(plan),/INVALID_SERIES/);
 const duplicate=decisionSeriesTemplate();duplicate.seasons[0].episodes[1].id='episode-1';assert.throws(()=>seriesPlan(duplicate),/INVALID_SERIES/);
 assert.throws(()=>seriesPlan({...decisionSeriesTemplate(),seasons:[]}),/INVALID_SERIES/);
 assert.throws(()=>f.variant('unknown'),/INVALID_INPUT/);assert.throws(()=>f.variant('wechat-channels','missing'),/SERIES_EPISODE_MISSING/);
 assert.equal(f.series().revisions.length,2);
});
test('shared source changes flag only affected versions; explicit sync preserves drafts and stales review, boards and AI candidates',async t=>{
 const f=fixture(t),a=f.variant(),b=f.variant('xiaohongshu-video');ready(f,a);
 const original=f.project(a),oldKey=contentKey(original);
 const service=new CreatorService(f.store,{models:async()=>[{provider:'p',model:'m'}],async *stream(){yield {type:'text-delta',text:'Generated candidate'};yield {type:'finish',reason:{kind:'stop'}};}});
 const job=await service.call('job.start',{identityId:f.identityId,projectId:a,kind:'draft',provider:'p',model:'m',consent:true,brief:'Refine',referenceIds:[],version:f.store.read().version,operationId:randomUUID()});await service.idle();
 const unrelated=structuredClone(f.latest());unrelated.seasons[0].episodes[1].question='A different question';f.save(unrelated);assert.equal(seriesChanged(f.project(a),f.series()),false);
 const changed=structuredClone(f.latest());changed.seasons[0].episodes[0].evidence='New checked evidence';changed.seasons[0].episodes[0].question='Updated episode question';f.save(changed);
 assert.equal(seriesChanged(f.project(a),f.series()),true);assert.equal(seriesChanged(f.project(b),f.series()),true);assert.deepEqual(f.project(a),original);
 f.sync(a);const synced=f.project(a);assert.equal(seriesChanged(synced,f.series()),false);assert.equal(seriesChanged(f.project(b),f.series()),true);
 assert.deepEqual(synced.revisions,original.revisions);assert.deepEqual(synced.storyboards,original.storyboards);assert.deepEqual(synced.reviews,original.reviews);assert.equal(synced.plans.length,original.plans.length+1);assert.notEqual(contentKey(synced),oldKey);assert.equal(storyboardCurrent(synced),false);
 assert.throws(()=>f.mutate('job.adopt',{identityId:f.identityId,id:job.id}),/PLAN_CONFLICT/);
 assert.match(synced.plans.at(-1).research,/New checked evidence/);assert.equal(synced.topic.brief,'Updated episode question');
});
test('removed references and episodes keep existing project snapshots and history',t=>{
 const f=fixture(t),a=f.variant(),before=f.project(a);f.mutate('reference.remove',{identityId:f.identityId,id:f.referenceId});f.save(f.latest());
 assert.equal(f.latest().references[0].content,'A verified source');assert.equal(seriesChanged(f.project(a),f.series()),false);
 const plan=structuredClone(f.latest());plan.seasons[0].episodes.shift();f.save(plan);
 assert.deepEqual(f.project(a),before);assert.equal(seriesChanged(f.project(a),f.series()),true);assert.throws(()=>f.sync(a),/SERIES_EPISODE_MISSING/);assert.equal(f.series().revisions.length,3);
 f.save(f.series().revisions[0]);assert.equal(f.latest().references[0].id,f.referenceId,'Restoring history reuses the trusted saved source even after removal');
});
test('platform planning caps are 90/180 seconds; shorter drafts are allowed, voice extension is blocked before render jobs',async t=>{
 const f=fixture(t),a=f.variant(),b=f.variant('xiaohongshu-video');
 assert.equal(storyboard(board([45,45]),f.project(a)).shots.length,2);assert.throws(()=>storyboard(board([46,45]),f.project(a)),/VIDEO_DURATION_LIMIT/);
 assert.equal(storyboard(board([60,60,60]),f.project(b)).shots.length,3);assert.throws(()=>storyboard(board([60,60,60,1]),f.project(b)),/VIDEO_DURATION_LIMIT/);
 assert.equal(storyboard(board([5]),f.project(a)).shots.length,1);ready(f,a);
 const p=f.project(a),key=contentKey(p),state={version:0,jobs:[],assets:[],bindings:{},music:null,volume:.12};
 for(const s of p.storyboards.at(-1).shots){state.assets.push({id:s.id+'v',slot:s.id,kind:'image',key},{id:s.id+'a',slot:s.id,kind:'audio',duration:46,key});state.bindings[s.id]={visual:s.id+'v',voice:s.id+'a'};}
 assert.equal(renderReadiness(p,state).reason,'VIDEO_DURATION_LIMIT');assert.equal(renderReadiness(p,state).seconds,92);
 const root=await mkdtemp(join(tmpdir(),'creator-series-')),media=new ProductionService(f.store,root,{read:async()=>undefined,write:async()=>{}});
 try{f.store.db.prepare('INSERT INTO production VALUES (?,?)').run(a,JSON.stringify(state));await assert.rejects(media.call('media.start',{identityId:f.identityId,projectId:a,key,kind:'render',operationId:randomUUID()}),/VIDEO_DURATION_LIMIT/);assert.equal(media.state(a).jobs.length,0);}
 finally{media.dispose();await media.idle();await rm(root,{recursive:true,force:true});}
});

import {VIDEO_TEMPLATES,applyVideoTemplate,videoTemplate} from '../packages/joyhouse-dsh-creator/src/video-templates.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts'
import {CreatorService} from '../packages/joyhouse-dsh-creator/src/service.ts'
import {storyboard,parseStoryboard,storyboardCurrent,productionPackage} from '../packages/joyhouse-dsh-creator/src/storyboard.ts'
import {reviewed,stage} from '../packages/joyhouse-dsh-creator/src/workflow.ts'
const board={aspectRatio:'9:16',fps:30,style:'news-explainer',continuity:'Blue graphics',musicDirection:'Quiet instrumental',shots:[{id:'s1',title:'Hook',durationSeconds:8,narration:'Explain a question',visual:'A diagram',subtitle:'First caption',prompt:'Diagram builds from left to right; no text',sourceIds:[]},{id:'s2',title:'Close',durationSeconds:12,narration:'A conclusion',visual:'Conclusion card',subtitle:'Second caption',prompt:'Calm geometric composition',sourceIds:[]}]}
function fixture(t){
 const store=new CreatorStore(':memory:'),calls=[]
 const gateway={models:async()=>[{provider:'p',model:'m'}],async *stream(...args){calls.push(args);yield{type:'text-delta',text:JSON.stringify(board)};yield{type:'finish',reason:{kind:'stop'}}}}
 const service=new CreatorService(store,gateway);t.after(()=>service.dispose())
 const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()})
 const identityId=mutate('identity.save',{profile:{name:'A',platform:'视频号',positioning:'科技',audience:'创业者',tone:'专业',boundaries:'不虚构',style:''}}).id
 const topicId=mutate('topic.add',{identityId,title:'Topic',brief:'Evidence'}).id
 const id=mutate('project.create',{identityId,topicId,format:'video-script',referenceIds:[]}).id
 mutate('project.plan',{identityId,id,basePlan:null,research:'Evidence checked',outline:'Hook → analysis → close'})
 mutate('project.save',{identityId,id,baseRevision:null,content:'SAVED_DRAFT'})
 const p=()=>store.read().projects.find(p=>p.id===id)
 const bases=()=>({identityId,id,basePlan:p().plans.at(-1).id,baseRevision:p().revisions.at(-1).id,baseStoryboard:p().storyboards?.at(-1)?.id??null})
 const save=(value=board)=>mutate('project.storyboard',{...bases(),storyboard:value})
 const review=()=>mutate('project.review',{...bases(),checks:{facts:true,sources:true,voice:true},note:''})
 const start=()=>service.call('job.start',{identityId,projectId:id,kind:'storyboard',brief:'Make the explanation clearer',provider:'p',model:'m',consent:true,version:store.read().version,operationId:randomUUID()})
 return{store,service,mutate,identityId,topicId,id,p,bases,save,review,start,calls,gateway}
}
test('storyboards preserve versions, isolation and exact review binding',async t=>{
 const f=fixture(t)
 assert.equal(stage(f.p()),'storyboardStage');assert.throws(f.review,/STORYBOARD_REQUIRED/)
 f.save();assert.equal(stage(f.p()),'reviewStage');assert.equal(storyboardCurrent(f.p()),true)
 const old=f.bases();f.review();assert.equal(reviewed(f.p()),true)
 f.save({...board,musicDirection:'No music'});assert.equal(reviewed(f.p()),false);assert.equal(f.p().storyboards.length,2);assert.equal(f.p().storyboards[0].musicDirection,'Quiet instrumental')
 assert.throws(()=>f.mutate('project.storyboard',{...old,storyboard:board}),/STORYBOARD_CONFLICT/)
 assert.throws(()=>f.mutate('project.review',{...old,checks:{facts:true,sources:true,voice:true},note:''}),/STORYBOARD_CONFLICT/)
 const other=f.mutate('identity.save',{profile:{...f.p().profile,name:'Other'}}).id
 assert.throws(()=>f.mutate('project.storyboard',{...f.bases(),identityId:other,storyboard:board}),/WRONG_IDENTITY/)
 f.review();f.mutate('project.save',{...f.bases(),content:'New draft'})
 assert.equal(storyboardCurrent(f.p()),false);assert.equal(reviewed(f.p()),false)
 await assert.rejects(f.service.call('export.production',{identityId:f.identityId,id:f.id}),/REVIEW_REQUIRED/)
 assert.throws(()=>f.save({...board,shots:[{...board.shots[0],sourceIds:['other-identity-reference']}]}),/INVALID_STORYBOARD/)
})
test('reviewed production export uses integer frames, sanitizes SRT and never invents media',async t=>{
 const f=fixture(t);f.save({...board,shots:[{...board.shots[0],subtitle:'<b>Text</b>\nnext --> line'},board.shots[1]]});f.review()
 const out=await f.service.call('export.production',{identityId:f.identityId,id:f.id}),json=JSON.parse(out.json)
 assert.equal(json.schema,'joyhouse.video-plan.v1');assert.equal(json.status,'planning-only')
 assert.equal(json.durationInFrames,600);assert.deepEqual(json.shots.map(s=>[s.fromFrame,s.durationInFrames]),[[0,240],[240,360]])
 assert.match(out.srt,/00:00:00,000 --> 00:00:08,000/);assert.match(out.srt,/00:00:08,000 --> 00:00:20,000/)
 assert.doesNotMatch(out.srt,/<b>|\nnext/);assert.match(out.srt,/next → line/)
 assert.equal(json.subtitleTiming,'estimated-per-shot');assert.equal(json.shots.some(s=>'path'in s||'assetUrl'in s),false)
 const markdown=await f.service.call('export',{identityId:f.identityId,id:f.id});assert.match(markdown.markdown,/分镜制作计划/)
 f.mutate('project.plan',{...f.bases(),research:'Updated source',outline:'New plan'})
 assert.equal(storyboardCurrent(f.p()),false);assert.throws(()=>productionPackage(f.p()),/STORYBOARD_REQUIRED/)
})
test('AI storyboard is validated before completion and explicit adoption rejects stale input',async t=>{
 const f=fixture(t),job=await f.start();await f.service.idle()
 assert.equal(f.p().storyboards,undefined);assert.match(f.calls[0][2],/SAVED_DRAFT/);assert.match(f.calls[0][2],/Make the explanation clearer/)
 f.mutate('job.adopt',{identityId:f.identityId,id:job.id});assert.equal(f.p().storyboards[0].origin,'model')
 const second=await f.start();await f.service.idle();assert.match(f.calls[1][2],/currentStoryboard/)
 f.save({...board,continuity:'New direction'})
 assert.throws(()=>f.mutate('job.adopt',{identityId:f.identityId,id:second.id}),/STORYBOARD_CONFLICT/)
 const third=await f.start();await f.service.idle();f.mutate('project.save',{...f.bases(),content:'Edited while generating'})
 assert.throws(()=>f.mutate('job.adopt',{identityId:f.identityId,id:third.id}),/DRAFT_CONFLICT/)
 f.gateway.stream=async function*(){yield{type:'text-delta',text:'not JSON'};yield{type:'finish',reason:{kind:'stop'}}}
 await f.start();await f.service.idle();assert.equal(f.store.read().jobs.at(-1).status,'failed');assert.equal(f.store.read().jobs.at(-1).error,'INVALID_STORYBOARD')
 assert.equal(f.p().storyboards.length,2)
})
test('storyboard contract rejects unsupported formats, foreign references and malformed timelines',t=>{
 const f=fixture(t)
 for(const invalid of [null,{}, {...board,fps:29.97},{...board,shots:[]},{...board,shots:[board.shots[0],board.shots[0]]},{...board,shots:[{...board.shots[0],durationSeconds:-1}]},{...board,shots:[{...board.shots[0],durationSeconds:1.5}]},{...board,shots:Array.from({length:11},(_,i)=>({...board.shots[0],id:'s'+i,durationSeconds:60}))}])assert.throws(()=>storyboard(invalid,f.p()))
 assert.deepEqual(parseStoryboard('```json\n'+JSON.stringify(board)+'\n```',f.p()),board)
 assert.throws(()=>storyboard(board,{...f.p(),format:'article'}),/VIDEO_ONLY/)
 const article=f.mutate('project.create',{identityId:f.identityId,topicId:f.topicId,format:'article',referenceIds:[]}).id
 f.mutate('project.plan',{identityId:f.identityId,id:article,basePlan:null,research:'Evidence',outline:'Plan'})
 f.mutate('project.save',{identityId:f.identityId,id:article,baseRevision:null,content:'Article'})
 const p=f.store.read().projects.find(p=>p.id===article)
 assert.throws(()=>f.mutate('project.storyboard',{identityId:f.identityId,id:article,baseRevision:p.revisions[0].id,basePlan:p.plans[0].id,baseStoryboard:null,storyboard:board}),/VIDEO_ONLY/)
})

test('versioned templates preserve shot edits, survive storage/export and reject unknown versions', t=>{
 const f=fixture(t),original=structuredClone(board);
 for(const template of VIDEO_TEMPLATES){
  const next=applyVideoTemplate(board,template);assert.deepEqual(next.shots,original.shots);assert.deepEqual(board,original);
  f.save(next);assert.deepEqual(f.p().storyboards.at(-1).template,{id:template.id,version:1});
  assert.deepEqual(JSON.parse(productionPackage(f.p()).json).template,next.template);
  assert.equal(videoTemplate(next.template),template);
 }
 assert.equal(f.p().storyboards.length,3);
 assert.throws(()=>f.save({...board,template:{id:'professional-news',version:2}}),/INVALID_VIDEO_TEMPLATE/);
 assert.throws(()=>f.save({...board,template:{id:'https://untrusted/template.js',version:1}}),/INVALID_VIDEO_TEMPLATE/);
 assert.throws(()=>f.save({...board,template:null}),/INVALID_VIDEO_TEMPLATE/);
 assert.equal(storyboard(board,f.p()).template,undefined);
})

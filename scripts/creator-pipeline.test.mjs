import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts'
import {CreatorService} from '../packages/joyhouse-dsh-creator/src/service.ts'
import {readCreative,readScript,readBrief} from '../packages/joyhouse-dsh-creator/src/pipeline/content.ts'
import {storyboardCurrent} from '../packages/joyhouse-dsh-creator/src/storyboard.ts'
import {PipelineService} from '../packages/joyhouse-dsh-creator/src/pipeline/service.ts'

const brief={title:'豆浆机早餐',product:'家用豆浆机',sellingPoints:'三分钟出豆浆',audience:'上班族',goal:'新品推广',platform:'视频号',durationSeconds:20,aspectRatio:'9:16',callToAction:'点击了解',facts:'实验室计时 2 分 58 秒',forbidden:'不出现绝对化用语',tone:'亲切'}
const direction=(id,title,angle)=>({id,title,angle,message:'三分钟做好早餐',hook:'闹钟响时锅已经在工作',mood:'温暖',structure:'钩子、方案、证明、号召',subject:'奶白色豆浆机，圆形机身，暖色晨光，浅景深',style:'生活感纪实',avoid:'不出现价格'})
const creative=JSON.stringify({directions:[direction('a','清晨','从一天的开始切入'),direction('b','前后对比','做早餐前后对比'),direction('c','计时挑战','现场计时')],recommended:1})
const script=JSON.stringify({titleOptions:['标题一','标题二','标题三'],beats:[
 {beat:'hook',narration:'早上来不及做早餐？',onScreen:'3 分钟',visual:'厨房台面',seconds:4},
 {beat:'solution',narration:'按下按钮，三分钟就好。',onScreen:'',visual:'产品特写',seconds:6},
 {beat:'proof',narration:'实验室实测不到三分钟。',onScreen:'',visual:'计时器',seconds:5},
 {beat:'cta',narration:'点击下方了解。',onScreen:'',visual:'产品与标志',seconds:5}]})
const storyboard=JSON.stringify({aspectRatio:'9:16',fps:30,style:'documentary',continuity:'奶白色圆形机身',musicDirection:'轻快',shots:[
 {id:'shot-1',title:'开场',durationSeconds:8,narration:'早上来不及做早餐？',visual:'厨房',subtitle:'3 分钟',prompt:'奶白色豆浆机在晨光厨房',sourceIds:[]},
 {id:'shot-2',title:'方案',durationSeconds:12,narration:'按下按钮，三分钟就好。',visual:'特写',subtitle:'',prompt:'产品特写，奶白色圆形机身',sourceIds:[]}]})

// A scripted text model: the stage is recognised from the task wording the plugin sends.
function model(outputs,hold){
 const calls=[]
 return {calls,models:async()=>[{provider:'test',providerName:'Test',model:'text',name:'Text'}],async *stream(provider,name,prompt,system){
  const kind=prompt.includes('创意策划')?'creative':prompt.includes('编剧')?'script':'storyboard';calls.push({kind,prompt,system})
  if(hold)await hold
  const text=outputs(kind,calls.length)
  yield {type:'text-delta',text};yield {type:'finish',reason:{kind:'stop'}}
 }}
}
const profile={name:'Demo',platform:'视频号',positioning:'家电',audience:'上班族',tone:'亲切',boundaries:'不编造',style:''}
async function fixture(t,outputs,{mode='custom',hold,path}={}){
 const store=new CreatorStore(path??':memory:'),gateway=model(outputs,hold),service=new CreatorService(store,gateway)
 t.after(()=>service.dispose())
 const identityId=store.mutate('identity.save',{profile,version:store.read().version,operationId:randomUUID()}).id
 const call=(method,d={})=>service.call(method,{identityId,...d,version:store.read().version,operationId:randomUUID()})
 const {id}=await call('pipeline.create',{mode,brief})
 const view=()=>call('pipeline.state',{id})
 const settle=async()=>{for(let n=0;n<400;n++){const state=await view();if(!state.run&&!state.stages.some(item=>item.status==='running'))return state;await new Promise(resolve=>setTimeout(resolve,5))}throw Error('pipeline did not settle')}
 const stage=(state,name)=>state.stages.find(item=>item.stage===name)
 return{store,gateway,service,identityId,id,call,view,settle,stage}
}

test('brief, creative and script candidates are accepted only as the fixed structure',()=>{
 assert.equal(readBrief(brief).durationSeconds,20)
 for(const bad of [{...brief,durationSeconds:5},{...brief,aspectRatio:'4:3'},{...brief,title:''},{...brief,sellingPoints:' '},{...brief,product:'x'.repeat(501)}])assert.throws(()=>readBrief(bad),/INVALID_INPUT/)
 const parsed=readCreative(creative);assert.equal(parsed.directions.length,3);assert.equal(parsed.recommended,1)
 const first=JSON.parse(creative).directions[0],second=JSON.parse(creative).directions[1]
 for(const bad of ['抱歉，我无法完成。','```json\n{"directions":[]}\n```',JSON.stringify({directions:[{...first,subject:''},second],recommended:0}),JSON.stringify({directions:[first,second],recommended:2}),JSON.stringify({directions:[first,{...second,id:'a'}],recommended:0}),JSON.stringify({directions:[first,{...second,id:'有 空格'}],recommended:0})])
  assert.throws(()=>readCreative(bad),/PIPELINE_OUTPUT_INVALID/)
 assert.equal(readScript(script,20).beats.length,4)
 const reordered=JSON.parse(script)
 reordered.beats=[reordered.beats[3],...reordered.beats.slice(0,3)];assert.throws(()=>readScript(JSON.stringify(reordered),20),/PIPELINE_OUTPUT_INVALID/)
 const long=JSON.parse(script);long.beats[1].narration='很'.repeat(90);assert.throws(()=>readScript(JSON.stringify(long),20),/PIPELINE_OUTPUT_INVALID/)
 assert.throws(()=>readScript(script,60),/PIPELINE_OUTPUT_INVALID/)
 assert.throws(()=>readScript(JSON.stringify({titleOptions:['一个'],beats:JSON.parse(script).beats}),20),/PIPELINE_OUTPUT_INVALID/)
})

test('custom video stops at every candidate and only adoption advances the project',async t=>{
 const f=await fixture(t,kind=>kind==='creative'?creative:kind==='script'?script:storyboard)
 let state=await f.view();assert.equal(state.mode,'custom');assert.equal(state.next,'creative');assert.equal(f.stage(state,'brief').status,'done');assert.equal(f.stage(state,'final').status,'later')
 await assert.rejects(f.call('pipeline.run',{id:f.id,provider:'test',model:'text'}),/CONSENT_REQUIRED/)
 const run=await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true,feedback:'更温暖一点'})
 assert.ok(run.jobId);assert.equal(f.gateway.calls[0].kind,'creative');assert.match(f.gateway.calls[0].prompt,/更温暖一点/);assert.equal(f.store.read().projects[0].plans,undefined)
 await assert.rejects(f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true}),/BUSY/)
 await assert.rejects(f.call('pipeline.brief.save',{id:f.id,baseBrief:state.briefs.at(-1).id,brief}),/BUSY/)
 state=await f.settle();assert.equal(f.stage(state,'creative').status,'candidate');assert.equal(state.next,'creative');assert.equal(state.runs.at(-1).status,'done')
 // Adopting a direction writes the plan that the later stages and the existing review rules depend on.
 await f.call('pipeline.adopt',{id:f.id,stage:'creative',candidateId:state.creatives.at(-1).id,directionId:'b'})
 state=await f.view();assert.equal(state.next,'script')
 const project=f.store.read().projects[0];assert.equal(project.plans.length,1);assert.match(project.plans[0].outline,/前后对比/);assert.match(project.plans[0].research,/实验室计时/)
 await assert.rejects(f.call('pipeline.adopt',{id:f.id,stage:'script',candidateId:'missing'}),/PIPELINE_STALE/)
 await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true});state=await f.settle()
 assert.equal(f.stage(state,'script').status,'candidate');assert.match(f.gateway.calls.at(-1).prompt,/选定的创意方向（数据）/);assert.equal(f.gateway.calls.at(-1).kind,'script')
 await f.call('pipeline.adopt',{id:f.id,stage:'script',candidateId:state.scripts.at(-1).id})
 state=await f.view();assert.equal(state.next,'storyboard');assert.match(f.store.read().projects[0].revisions.at(-1).content,/开场钩子/)
 await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true});state=await f.settle()
 const job=state.jobs.find(item=>item.kind==='storyboard');assert.equal(job.status,'completed');assert.equal(f.stage(state,'storyboard').status,'candidate');assert.equal(storyboardCurrent(f.store.read().projects[0]),false)
 await f.call('pipeline.adopt',{id:f.id,stage:'storyboard',jobId:job.id})
 state=await f.view();assert.equal(state.next,null);assert.equal(f.stage(state,'storyboard').status,'done');assert.equal(storyboardCurrent(f.store.read().projects[0]),true)
 await assert.rejects(f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true}),/PIPELINE_COMPLETE/)
 // Adopting another direction retires the script and storyboard built on the first one.
 await f.call('pipeline.adopt',{id:f.id,stage:'creative',candidateId:state.creatives.at(-1).id,directionId:'a'})
 state=await f.view();assert.equal(state.next,'script');assert.equal(f.store.read().projects[0].plans.length,2)
 for(const call of f.gateway.calls){assert.match(call.prompt,/简报（数据）/);assert.match(call.system,/不得调用工具/)}
})

test('standard video adopts each stage and runs from brief to storyboard after one confirmation',async t=>{
 const f=await fixture(t,kind=>kind==='creative'?creative:kind==='script'?script:storyboard,{mode:'standard'})
 await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true})
 const state=await f.settle();assert.equal(state.next,null)
 assert.deepEqual(f.gateway.calls.map(call=>call.kind),['creative','script','storyboard']);assert.equal(state.runs.at(-1).status,'done')
 const project=f.store.read().projects[0];assert.equal(project.plans.length,1);assert.equal(project.revisions.length,1);assert.equal(project.storyboards.at(-1).shots.length,2);assert.equal(storyboardCurrent(project),true)
 assert.equal(state.adopted.directionId,'b')
 // A single stage can still be regenerated with feedback without touching the adopted result.
 await f.call('pipeline.generate',{id:f.id,stage:'creative',provider:'test',model:'text',consent:true,feedback:'再轻松一些'});const after=await f.settle()
 assert.equal(f.gateway.calls.at(-1).kind,'creative');assert.match(f.gateway.calls.at(-1).prompt,/再轻松一些/);assert.equal(f.stage(after,'creative').status,'candidate');assert.equal(after.next,null);assert.equal(after.creatives.length,2)
})

test('a malformed structure is retried once with the reason; other failures wait for the user',async t=>{
 let attempts=0
 const f=await fixture(t,kind=>kind==='creative'?(++attempts===1?'抱歉，我无法完成。':creative):kind==='script'?script:storyboard,{mode:'standard'})
 await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true})
 let state=await f.settle();assert.equal(attempts,2);assert.match(f.gateway.calls[1].prompt,/未通过校验（PIPELINE_OUTPUT_INVALID）/);assert.equal(f.stage(state,'creative').attempts,2);assert.equal(state.creatives.length,1)
 assert.equal(state.next,null);assert.equal(state.runs.at(-1).status,'done');assert.deepEqual(f.gateway.calls.map(call=>call.kind),['creative','creative','script','storyboard'])
 const g=await fixture(t,()=>'这不是 JSON',{mode:'standard'})
 await g.call('pipeline.run',{id:g.id,provider:'test',model:'text',consent:true})
 state=await g.settle();assert.equal(g.gateway.calls.length,2);assert.equal(f.stage(state,'creative').status,'attention');assert.equal(f.stage(state,'creative').attempts,2);assert.equal(state.runs.at(-1).status,'attention');assert.equal(state.next,'creative')
 const h=await fixture(t,()=>{throw Error('model down')},{mode:'standard'})
 await h.call('pipeline.run',{id:h.id,provider:'test',model:'text',consent:true})
 state=await h.settle();assert.equal(h.gateway.calls.length,1);assert.equal(f.stage(state,'creative').status,'attention');assert.equal(f.stage(state,'creative').note,'MODEL_FAILED')
})

test('director stages cannot be started by hand and a new brief retires earlier work',async t=>{
 const f=await fixture(t,kind=>kind==='creative'?creative:script)
 for(const kind of ['creative','script'])await assert.rejects(f.call('job.start',{kind,projectId:f.id,provider:'test',model:'text',consent:true,brief:''}),/INVALID_INPUT/)
 for(const method of ['pipeline.job','pipeline.result','pipeline.finish'])await assert.rejects(f.call(method,{id:f.id,stage:'creative',run:'x',jobId:'x'}),/INVALID_INPUT/)
 await assert.rejects(f.call('pipeline.run',{id:f.id,provider:'test',model:'nope',consent:true}),/MODEL_UNAVAILABLE/)
 await assert.rejects(f.call('pipeline.brief.save',{id:f.id,baseBrief:'stale',brief}),/PIPELINE_CONFLICT/)
 await assert.rejects(f.call('pipeline.run',{id:'missing',provider:'test',model:'text',consent:true}),/NOT_FOUND/)
 await f.call('pipeline.run',{id:f.id,provider:'test',model:'text',consent:true});const state=await f.settle()
 // The old work stays in history but no longer counts for the new brief.
 await f.call('pipeline.brief.save',{id:f.id,baseBrief:state.briefs.at(-1).id,brief:{...brief,title:'新标题'}})
 assert.equal(f.store.read().projects[0].title,'新标题');assert.equal(f.store.read().projects[0].revisions.length,0)
 await assert.rejects(f.call('pipeline.adopt',{id:f.id,stage:'creative',candidateId:state.creatives.at(-1).id}),/PIPELINE_STALE/)
 // A script cannot be requested before a direction is adopted.
 await assert.rejects(f.call('pipeline.generate',{id:f.id,stage:'script',provider:'test',model:'text',consent:true}),/PIPELINE_ORDER/)
})

test('cancelling abandons the model call and a restart never resumes a run by itself',async()=>{
 let release;const hold=new Promise(resolve=>{release=resolve})
 const root=await mkdtemp(join(tmpdir(),'creator-pipeline-')),path=join(root,'creator.sqlite')
 const a=new CreatorService(new CreatorStore(path),model(()=>creative,hold)),identityId=a.store.mutate('identity.save',{profile,version:a.store.read().version,operationId:randomUUID()}).id
 const call=(service,method,d={})=>service.call(method,{identityId,...d,version:service.store.read().version,operationId:randomUUID()})
 const {id}=await call(a,'pipeline.create',{mode:'standard',brief})
 await call(a,'pipeline.run',{id,provider:'test',model:'text',consent:true})
 await call(a,'pipeline.cancel',{id})
 let state=await call(a,'pipeline.state',{id});assert.equal(state.run,null);assert.equal(state.runs.at(-1).status,'stopped');assert.equal(state.stages.find(item=>item.stage==='creative').status,'attention')
 // The process goes away with a model call still open: nothing is resumed or resubmitted on the next start.
 await call(a,'pipeline.run',{id,provider:'test',model:'text',consent:true})
 a.dispose();release()
 const b=new CreatorService(new CreatorStore(path),model(()=>creative))
 try{
  state=await call(b,'pipeline.state',{id});assert.equal(state.run,null);assert.equal(state.runs.at(-1).status,'stopped');assert.equal(state.runs.at(-1).note,'INTERRUPTED')
  assert.equal(state.stages.find(item=>item.stage==='creative').status,'attention');assert.equal(state.stages.find(item=>item.stage==='creative').note,'INTERRUPTED')
  assert.equal(b.store.read().jobs.filter(job=>job.status==='running').length,0)
 }finally{b.dispose();await rm(root,{recursive:true,force:true})}
})

test('a completed job whose content cannot be read ends the run for the user instead of looping',async t=>{
 const store=new CreatorStore(':memory:');t.after(()=>store.close())
 store.db.exec('CREATE TABLE IF NOT EXISTS pipeline (id TEXT PRIMARY KEY, document TEXT NOT NULL)')
 // Stands in for a job that was marked completed elsewhere with unusable content.
 const jobs={launch(id){setTimeout(()=>store.finish(id,'completed',JSON.stringify({directions:[]})),5)},
  async wait(id){for(;;){const job=store.read().jobs.find(item=>item.id===id);if(job&&job.status!=='running')return job;await new Promise(resolve=>setTimeout(resolve,2))}},cancel(){}}
 const service=new PipelineService(store,jobs,async()=>[{provider:'test',model:'text'}]);t.after(()=>service.dispose())
 const call=(method,d={})=>service.call(method,{...d,version:store.read().version,operationId:randomUUID()})
 const identityId=store.mutate('identity.save',{profile,version:store.read().version,operationId:randomUUID()}).id,{id}=await call('pipeline.create',{identityId,mode:'standard',brief})
 await call('pipeline.run',{identityId,id,provider:'test',model:'text',consent:true})
 let state
 for(let n=0;n<200;n++){state=await call('pipeline.state',{identityId,id});if(!state.run)break;await new Promise(resolve=>setTimeout(resolve,5))}
 assert.equal(state.run,null);assert.equal(state.runs.at(-1).status,'attention')
 assert.equal(state.stages.find(item=>item.stage==='creative').status,'attention');assert.equal(state.stages.find(item=>item.stage==='creative').note,'PIPELINE_OUTPUT_INVALID')
 assert.equal(store.read().jobs.length,1)
})

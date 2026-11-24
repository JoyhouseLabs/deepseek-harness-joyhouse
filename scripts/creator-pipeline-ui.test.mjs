import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { CreatorStore } from '../packages/joyhouse-dsh-creator/src/store.ts'
import { PipelineService } from '../packages/joyhouse-dsh-creator/src/pipeline/service.ts'
import { createNavigation } from '../packages/joyhouse-ui/src/navigation.ts'
import { zh } from '../packages/joyhouse-dsh-creator/src/client/locales.ts'

const direction=(id,title)=>({id,title,angle:'从一天的开始切入',message:'三分钟做好早餐',hook:'闹钟响时锅已经在工作',mood:'温暖',structure:'钩子、方案、号召',subject:'奶白色豆浆机，圆形机身',style:'生活感纪实',avoid:''})
const outputs={creative:{directions:[direction('a','清晨'),direction('b','前后对比'),direction('c','计时挑战')],recommended:0},
 script:{titleOptions:['标题一','标题二'],beats:[{beat:'hook',narration:'早上来不及做早餐？',onScreen:'3 分钟',visual:'厨房台面',seconds:5},{beat:'solution',narration:'按下按钮，三分钟就好。',onScreen:'',visual:'产品特写',seconds:5},{beat:'cta',narration:'点击下方了解。',onScreen:'',visual:'产品与标志',seconds:5}]},
 storyboard:{aspectRatio:'9:16',fps:30,style:'documentary',continuity:'奶白色圆形机身',musicDirection:'轻快',shots:[{id:'shot-1',title:'开场',durationSeconds:8,narration:'早上来不及做早餐？',visual:'厨房',subtitle:'3 分钟',prompt:'奶白色豆浆机在晨光厨房',sourceIds:[]},{id:'shot-2',title:'号召',durationSeconds:7,narration:'点击下方了解。',visual:'产品与标志',subtitle:'',prompt:'奶白色豆浆机与标志',sourceIds:[]}]}}

test('video making workspace runs the director from a brief to a storyboard and hands over to production',async t=>{
  const store=new CreatorStore(':memory:');t.after(()=>store.close())
  store.db.exec('CREATE TABLE IF NOT EXISTS pipeline (id TEXT PRIMARY KEY, document TEXT NOT NULL)')
  // The real director with scripted text jobs: each job completes with a valid candidate shortly after it starts.
  const jobs={launch(id){const job=store.read().jobs.find(item=>item.id===id);setTimeout(()=>store.finish(id,'completed',JSON.stringify(outputs[job.kind],null,2)),10)},
    async wait(id){for(;;){const job=store.read().jobs.find(item=>item.id===id);if(job&&job.status!=='running')return job;await new Promise(resolve=>setTimeout(resolve,5))}},
    cancel(_identityId,id){store.finish(id,'cancelled','','CANCELLED')}}
  const service=new PipelineService(store,jobs,async()=>[{provider:'test',providerName:'Test',model:'text',name:'Text'}]);t.after(()=>service.dispose())
  const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()})
  const identityId=mutate('identity.save',{profile:{name:'UI Demo',platform:'视频号',positioning:'家电',audience:'上班族',tone:'亲切',boundaries:'不虚构',style:''}}).id
  const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'})
  const old=new Map()
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true})){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url))
  const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React
  let registration;window.__ModuleLoader__={load(value){registration=value}}
  await import('../packages/joyhouse-dsh-creator/lib/client.js?pipeline-test')
  const plugin=registration.factory(require),slots=[],navigation=createNavigation()
  const rpc={async call(_channel,_endpoint,{method,params},signal){
    try {
      if(/^pipeline\.(state|run|generate|cancel)$/.test(method))return {ok:true,value:await service.call(method,params)}
      return {ok:true,value:method==='state'?store.read():method==='models'?[{provider:'test',providerName:'Test',model:'text',name:'Text'}]:store.mutate(method,params)}
    }catch(error){return {ok:false,error:{code:'internal',message:error.message}}}
  }}
  plugin.apply({effect:fn=>fn(),locale:{register:()=>()=>{},bind:()=>key=>zh[key]},get:name=>name==='connection'?{rpc}:navigation,
    slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return ()=>{}}}})
  const slot=slots.find(item=>item.options.name==='joyhouse.workspace')
  const root=createRoot(document.querySelector('#app'))
  t.after(async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,value]of old){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}})
  navigation.open('creator')
  await act(async()=>root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null})))
  const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text)
  const buttons=text=>[...document.querySelectorAll('button')].filter(b=>b.textContent===text)
  async function click(text){const b=button(text);assert.ok(b,text);await act(async()=>b.click())}
  async function fill(label,value){const el=[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,textarea');assert.ok(el,label);await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?dom.window.HTMLInputElement.prototype:dom.window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}))})}
  async function choose(label,value){const el=[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('select');assert.ok(el,label);await act(async()=>{el.value=value;el.dispatchEvent(new dom.window.Event('change',{bubbles:true}))})}
  const settle=ms=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,ms))})
  const rail=()=>[...document.querySelectorAll('.creation-steps button')]
  const model=JSON.stringify(['test','text'])
  // Consent is asked again before every run, because each run sends material to the model.
  const consent=()=>act(async()=>{const box=document.querySelector('label.check input[type=checkbox]');assert.equal(box.disabled,false);if(!box.checked)box.click()})

  await click(zh.open);await click(zh.pipeline)
  assert.ok(document.body.textContent.includes(zh.pipelineEmpty))
  await click(zh.pipelineNew)
  await fill(zh.briefTitle,'豆浆机早餐');await fill(zh.briefProduct,'家用豆浆机');await fill(zh.briefSellingPoints,'三分钟出豆浆');await fill(zh.briefDuration,'15')
  await choose(zh.pipelineMode,'custom');await click(zh.save)
  await click(zh.pipelineOpen)
  assert.equal(rail().length,9);assert.equal(rail()[0].textContent,'1. '+zh.stageBrief+' · '+zh.stageDone)
  assert.equal(rail()[5].disabled,true);assert.equal(button(zh.pipelineRun+' · '+zh.stageCreative).disabled,true)

  // Creative: three candidates, each waiting for an explicit choice. The waiting stage opens by itself.
  await choose(zh.model,model);await act(async()=>document.querySelector('label.check input[type=checkbox]').click())
  await click(zh.pipelineRun+' · '+zh.stageCreative);await settle(3200)
  assert.equal(buttons(zh.pipelineAdoptCreative).length,3);assert.ok(document.body.textContent.includes('清晨'))
  assert.equal(rail()[1].textContent,'2. '+zh.stageCreative+' · '+zh.stageCandidate)
  await act(async()=>buttons(zh.pipelineAdoptCreative)[1].click())
  assert.equal(buttons(zh.pipelineAdoptCreative)[1].getAttribute('aria-pressed'),'true')
  assert.equal(rail()[1].textContent,'2. '+zh.stageCreative+' · '+zh.stageDone);assert.equal(rail()[2].disabled,false)
  assert.match(store.read().projects[0].plans[0].outline,/前后对比/)

  // Script: adopt, then the draft editor appears for hand edits.
  assert.equal(button(zh.pipelineRun+' · '+zh.stageScript).disabled,true)
  await consent();await click(zh.pipelineRun+' · '+zh.stageScript);await settle(3200)
  assert.equal(rail()[2].textContent,'3. '+zh.stageScript+' · '+zh.stageCandidate)
  assert.ok(document.body.textContent.includes('早上来不及做早餐？'));await click(zh.pipelineAdoptScript)
  assert.equal(button(zh.saveDraft).disabled,false);assert.equal(store.read().projects[0].revisions.length,1)

  // Storyboard: adopt the candidate, then the text stages are complete and production opens.
  await consent();await click(zh.pipelineRun+' · '+zh.stageStoryboard);await settle(3200)
  await click(zh.pipelineAdoptStoryboard)
  assert.equal(store.read().projects[0].storyboards.length,1);assert.ok(document.body.textContent.includes(zh.pipelineComplete))
  await click(zh.pipelineEnter)
  assert.equal(document.querySelector('[aria-current=step]').textContent,'3. '+zh.createMedia)
  assert.equal(button('← '+zh.pipelineBack).disabled,false)
})

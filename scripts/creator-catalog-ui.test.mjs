import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { contentKey } from '../packages/joyhouse-dsh-creator/src/media-types.ts'
import { CreatorStore } from '../packages/joyhouse-dsh-creator/src/store.ts'
import { createNavigation } from '../packages/joyhouse-ui/src/navigation.ts'
import { zh } from '../packages/joyhouse-dsh-creator/src/client/locales.ts'

test('creator media controls follow the gateway catalog and offer video from an adopted image',async t=>{
  const store=new CreatorStore(':memory:');t.after(()=>store.close())
  const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()})
  const identityId=mutate('identity.save',{profile:{name:'UI Demo',platform:'视频号',positioning:'专业',audience:'产品经理',tone:'克制',boundaries:'不虚构',style:''}}).id
  const topicId=mutate('topic.add',{identityId,title:'Demo topic',brief:'Evidence first'}).id
  mutate('project.create',{identityId,topicId,format:'video-script',referenceIds:[]})
  const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'})
  const old=new Map()
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true})){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url))
  const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React
  let registration;window.__ModuleLoader__={load(value){registration=value}}
  await import('../packages/joyhouse-dsh-creator/lib/client.js?catalog-test')
  const plugin=registration.factory(require),slots=[],navigation=createNavigation()
  const media={version:0,assets:[],jobs:[],bindings:{},music:null,volume:0.12};let startRequest
  // Only the gateway catalog says which video model can take a first frame; the token whitelist hides future-video.
  const catalog={source:'gateway',version:'t1',fetchedAt:null,models:[
    {id:'gpt-image-2',kind:'image',status:'experimental',outputs:{ratios:['1:1','9:16','16:9'],resolutions:['1024x1024','1024x1792','1792x1024']}},
    {id:'kling-video-v3',kind:'video',status:'experimental',inputs:{image:'base64',firstFrame:true},outputs:{ratios:['1:1','9:16','16:9'],resolutions:['720p'],seconds:{min:4,max:15,step:1}}},
    {id:'future-video',kind:'video',status:'verified',outputs:{ratios:['9:16'],resolutions:['720p']}}]}
  const gatewayBanks={custom:{mode:'custom',baseUrl:'https://example.com/v1',imageModel:'gpt-image-2',videoModel:'kling-video-v3',protocol:'openai-media-v1',configured:true},cloud:{mode:'cloud',baseUrl:'https://gateway.joyhouse.chat/v1',imageModel:'gpt-image-2',videoModel:'kling-video-v3',protocol:'openai-media-v1',configured:false}};let gatewayMode='custom'
  const rpc={async call(_channel,_endpoint,{method,params},signal){
    try {
      if(method==='media.catalog')return {ok:true,value:{models:['gpt-image-2','kling-video-v3'],prices:[],catalog}};
      if(method==='media.start'){startRequest=params;return {ok:true,value:{id:'job'}}}
      if(method==='media.bind'){media.bindings[params.slot]={visual:params.assetId};media.version++;return {ok:true,value:{saved:true}}}
      return {ok:true,value:method==='state'?store.read():method==='models'?[]:method==='media.state'?structuredClone(media):method==='media.config'?{...gatewayBanks[gatewayMode],custom:gatewayBanks.custom,cloud:gatewayBanks.cloud,tts:false}:method==='media.tools'?{ffmpeg:false,tts:false}:store.mutate(method,params)}
    }catch(error){return {ok:false,error:{code:'internal',message:error.message}}}
  }}
  plugin.apply({effect:fn=>fn(),locale:{register:()=>()=>{},bind:()=>key=>zh[key]},get:name=>name==='connection'?{rpc}:navigation,
    slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return ()=>{}}}})
  const slot=slots.find(s=>s.options.name==='joyhouse.workspace')
  const root=createRoot(document.querySelector('#app'))
  t.after(async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,value]of old){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}})
  navigation.open('creator')
  await act(async()=>root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null})))
  const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text)
  async function click(text){const b=button(text);assert.ok(b,text);await act(async()=>b.click())}
  async function fill(label,value){const el=[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('textarea');assert.ok(el,label);await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}))})}
  const settle=ms=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,ms))})
  await click(zh.open);await click(zh.projects);await click(zh.open)
  await fill(zh.researchNotes,'Research evidence');await fill(zh.outline,'Opening → facts → limits')
  await click(zh.savePlan)
  await fill(zh.write,'Draft for the shot')
  await click(zh.saveDraft)
  await click('2. '+zh.createStoryboard)
  await click(zh.addShot)
  for(const [label,value] of [[zh.shotTitle,'Opening'],[zh.visualIntent,'A blue diagram'],[zh.shotPrompt,'Slow pan over the diagram'],[zh.narration,'First narrated question'],[zh.shotSubtitle,'A question']]){
    const el=[...document.querySelectorAll('.shot-card label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,textarea');assert.ok(el,label)
    await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?dom.window.HTMLInputElement.prototype:dom.window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}))})
  }
  await click(zh.saveStoryboard)
  await click('3. '+zh.createMedia);await settle(50)
  const controls=()=>document.querySelector('.prompt-generation')
  const fromImage=()=>[...document.querySelectorAll('.prompt-generation button')].find(b=>b.textContent.startsWith(zh.generateVideoFromImage))
  // Duration limits come from the catalog entry, and no first-frame request exists without an adopted image.
  assert.equal(controls().querySelector('input[type=number]').min,'4');assert.equal(controls().querySelector('input[type=number]').max,'15')
  assert.equal(fromImage(),undefined)
  const shotId=store.read().projects[0].storyboards.at(-1).shots[0].id
  media.assets.push({id:'frame',kind:'image',mime:'image/png',slot:shotId,key:contentKey(store.read().projects[0]),origin:'gateway',prompt:'Slow pan over the diagram',created:new Date().toISOString(),duration:0,bytes:4})
  await settle(3300)
  const adopt=button(zh.adoptMedia);assert.ok(adopt);await act(async()=>adopt.click())
  assert.ok(fromImage());assert.equal(fromImage().matches(':disabled'),true);assert.ok(controls().textContent.includes(zh.videoFromImageHelp))
  const number=controls().querySelector('input[type=number]')
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(number,'5');number.dispatchEvent(new dom.window.Event('input',{bubbles:true}))})
  assert.equal(fromImage().matches(':disabled'),true)
  await act(async()=>controls().querySelector('input[type=checkbox]').click())
  assert.equal(fromImage().disabled,false)
  await act(async()=>fromImage().click())
  assert.deepEqual({kind:startRequest.kind,slot:startRequest.slot,firstFrame:startRequest.firstFrameAssetId,seconds:startRequest.durationSeconds,prompt:startRequest.prompt,consent:startRequest.consent},{kind:'video',slot:shotId,firstFrame:'frame',seconds:5,prompt:'Slow pan over the diagram',consent:true})
  // Cloud model choices list catalog models by kind and say where the list came from.
  // A mode switch that is still a draft has no cloud whitelist yet, so every catalog model stays selectable.
  const provider=document.querySelector('#creator-media-provider'),gatewaySelect=provider.querySelector('select')
  await act(async()=>{gatewaySelect.value='cloud';gatewaySelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}))})
  const selects=[...provider.querySelectorAll('select')];assert.equal(selects.length,3)
  assert.deepEqual([...selects[1].options].map(o=>o.value),['gpt-image-2']);assert.deepEqual([...selects[2].options].map(o=>o.value),['kling-video-v3','future-video'])
  assert.ok(provider.textContent.includes(zh.catalogFromGateway));assert.ok(provider.textContent.includes(zh.modelUnverified))
})

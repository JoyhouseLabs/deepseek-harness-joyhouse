import {xPackage} from '../packages/joyhouse-dsh-creator/src/x-posts.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { contentKey } from '../packages/joyhouse-dsh-creator/src/media-types.ts'
import { CreatorStore } from '../packages/joyhouse-dsh-creator/src/store.ts'
import { createNavigation } from '../packages/joyhouse-ui/src/navigation.ts'
import { zh, en } from '../packages/joyhouse-dsh-creator/src/client/locales.ts'

for (const format of ['xiaohongshu','article','video-script','youtube-video','x-post','x-thread']) {
test(`creator workflow UI (${format}) preserves edits and binds review to saved revisions`,async t=>{
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort())
  const store=new CreatorStore(':memory:');t.after(()=>store.close())
  const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()})
  const identityId=mutate('identity.save',{profile:{name:'UI Demo',platform:'小红书',positioning:'专业',audience:'产品经理',tone:'克制',boundaries:'不虚构',style:''}}).id
  const topicId=mutate('topic.add',{identityId,title:'Demo topic',brief:'Evidence first'}).id
  const projectId=mutate('project.create',{identityId,topicId,format,referenceIds:[]}).id
  const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'})
  const old=new Map()
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true})){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url))
  const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React
  let registration;window.__ModuleLoader__={load(value){registration=value}}
  await import('../packages/joyhouse-dsh-creator/lib/client.js?workflow-test-'+format)
  const plugin=registration.factory(require),slots=[],navigation=createNavigation()
  const media={version:0,assets:[],jobs:[],bindings:{},music:null,volume:0.12};let recordingImport, imageRequest, holdEdit=false, resolveEdit, editSignal;const editRequests=[];const library=[{id:'library-music',name:'Demo music',kind:'music',mime:'audio/mp4',duration:2},{id:'library-logo',name:'Demo logo',kind:'logo',mime:'image/png',duration:0}];
  const gatewayBanks={custom:{mode:'custom',baseUrl:'https://example.com/api/v1',imageModel:'test',videoModel:'test',protocol:'aiai-v1',configured:true},cloud:{mode:'cloud',baseUrl:'https://gateway.joyhouse.chat/v1',imageModel:'cloud-image',videoModel:'cloud-video',protocol:'openai-media-v1',configured:false}};let gatewayMode='custom';
  const clipboard=[];Object.defineProperty(dom.window.navigator,'clipboard',{value:{writeText:async text=>clipboard.push(text)},configurable:true});
  const rpc={async call(_channel,_endpoint,{method,params},signal){
    try {
      if(method==='media.x.export')return {ok:true,value:{...xPackage(store.read().projects.find(p=>p.id===params.projectId)),posts:xPackage(store.read().projects.find(p=>p.id===params.projectId)).posts.map(p=>({...p,image:null}))}};
      if(method==='edit.suggest'){editRequests.push(params);editSignal=signal;if(holdEdit)await new Promise(resolve=>{resolveEdit=resolve});return {ok:true,value:{text:'更清楚的表达'}}}
      if(method==='media.configure'){gatewayMode=params.mode;gatewayBanks[gatewayMode]={...gatewayBanks[gatewayMode],...params};return {ok:true,value:{saved:true}}}
      if(method==='media.test')return {ok:true,value:{models:['test']}};
      if(method==='media.library.list')return {ok:true,value:library};
      if(method==='media.library.use'){const item=library.find(a=>a.id===params.libraryId);media.assets.push({...item,kind:item.kind==='music'?'audio':'image',slot:item.kind,key:params.key,prompt:item.name,created:new Date().toISOString()});if(item.kind==='music')media.music=item.id;else media.logo={assetId:item.id,position:'bottom-right',width:.15,opacity:1};media.version++;media.currentRecipe='updated-'+media.version;return {ok:true,value:{saved:true}}}
      if(method==='media.logo'){media.logo={assetId:params.assetId,position:params.position,width:params.width,opacity:params.opacity};media.version++;media.currentRecipe='updated-'+media.version;return {ok:true,value:{saved:true}}}
      if(method==='media.library.preview')return {ok:true,value:{mime:'audio/mp4',base64:'dGVzdA=='}};
      if(method==='media.start'){imageRequest=params;return {ok:true,value:{id:'image-job'}}}
      if(method==='media.import'){recordingImport=params;media.assets.push({id:'recorded-audio',kind:'audio',mime:'audio/mp4',origin:'browser-recording',slot:params.slot,key:params.key,duration:2,bytes:4,created:new Date().toISOString(),prompt:''});media.version++;return {ok:true,value:{id:'recorded-audio'}}}
      if(method==='media.bind'){media.bindings[params.slot]={voice:params.assetId};media.version++;return {ok:true,value:{saved:true}}}
      if(method==='media.voice'){media.bindings[params.slot].voiceTiming=params.timing;media.version++;return {ok:true,value:{saved:true}}}
      if(method==='media.asset')return {ok:true,value:{mime:'audio/mp4',base64:'dGVzdA=='}};
      return {ok:true,value:method==='state'?store.read():method==='models'?[{provider:'test',providerName:'Test',model:'text',name:'Text'}]:method==='media.state'?structuredClone(media):method==='media.config'?{...gatewayBanks[gatewayMode],custom:gatewayBanks.custom,cloud:gatewayBanks.cloud,tts:false}:method==='media.tools'?{ffmpeg:false,tts:false}:store.mutate(method,params)}}
    catch(error){return {ok:false,error:{code:'internal',message:error.message}}}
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
  await click(zh.open);await click(zh.projects);await click(zh.open)
  assert.equal(document.querySelector('[aria-current=step]').textContent,'1. '+(format.startsWith('x-')?zh.xDraft:format==='youtube-video'?zh.longDraft:zh.createDraft))
  assert.equal(document.querySelector('.creator > .body > nav'),null);
  assert.equal(document.querySelectorAll('.creation-steps button').length,4);
  await fill(zh.researchNotes,'Research evidence');await fill(zh.outline,'Opening → facts → limits')
  await fill(zh.write,'Unsaved draft retained')
  await click(zh.savePlan)
  assert.equal(document.querySelector('.editor').value,'Unsaved draft retained')
  assert.match(document.body.textContent,/未保存/)
  await fill(zh.researchNotes,'Unsaved research retained')
  await click(zh.saveDraft)
  assert.ok([...document.querySelectorAll('textarea')].some(el=>el.value==='Unsaved research retained'))
  if(format==='xiaohongshu')assert.equal(button(zh.approveRevision).disabled,true)
  await click(zh.savePlan)
  assert.equal(store.read().projects[0].revisions[0].content,'Unsaved draft retained')
  assert.equal(store.read().projects[0].plans.length,2)
  assert.equal(button(zh.export).disabled,true)
  if(format.startsWith('x-')) {
    await click('2. '+zh.xPostsStage);
    await fill(zh.xPostBody,'中'.repeat(141));await click(zh.xSave);
    assert.ok(document.querySelector('.x-editor').textContent.includes('282 / 280'));
    assert.equal(button(zh.nextStep+' · '+zh.xImages).disabled,true);
    await fill(zh.xPostBody,'Fact with a limit https://example.com/source');
    await click('3. '+zh.xImages);await click('2. '+zh.xPostsStage);
    assert.equal(document.querySelector('.x-editor textarea').value,'Fact with a limit https://example.com/source','Step switches preserve unsaved post edits');
    if(format==='x-thread'){
      await click(zh.xInsert);assert.equal(document.querySelectorAll('.x-editor textarea').length,4);
      const body=document.querySelectorAll('.x-editor textarea')[2];
      await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value').set.call(body,'Second post');body.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});
      await act(async()=>document.querySelector('[aria-label="'+zh.xUp+' 2"]').click());
    } else assert.equal(button(zh.xInsert),undefined);
    await click(zh.xSave);assert.equal(button(zh.nextStep+' · '+zh.xImages).disabled,false);
    const saved=store.read().projects[0].layouts.at(-1);assert.equal(saved.pages.length,format==='x-thread'?2:1);
    if(format==='x-thread')assert.equal(saved.pages[0].body,'Second post');
    await click('3. '+zh.xImages);assert.equal(button(zh.previewArticle),undefined);
    await click('4. '+zh.xPreviewExport);
    const approve=button(zh.approveRevision);assert.ok(approve);
    for(const input of approve.parentElement.querySelectorAll('input[type=checkbox]'))await act(async()=>input.click());
    await click(zh.approveRevision);await click(zh.xCopyPost);
    assert.deepEqual(clipboard,[saved.pages[0].body]);
    await click('2. '+zh.xPostsStage);await fill(zh.xPostBody,'Changed after review');await click(zh.xSave);
    assert.equal(button(zh.xCopyPost).matches(':disabled'),true);
    return;
  }
  if(format==='youtube-video'){
    await click('2. '+zh.longStoryboard);await click(zh.saveStoryboard);
    let saved=store.read().projects[0].storyboards.at(-1);assert.equal(saved.aspectRatio,'16:9');assert.equal(saved.chapters.length,3);assert.equal(saved.shots.length,0);
    assert.equal(button(zh.nextStep+' · '+zh.createMedia).disabled,true,'An empty chapter plan is not ready for assets');
    await click('2. '+zh.chapterEvidence+' · 0s');
    const targetSelect=[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===zh.chapterSelect).querySelector('select');assert.equal(targetSelect.value,saved.chapters[1].id);
    await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value').set.call(targetSelect,saved.chapters[2].id);targetSelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
    assert.match(document.querySelector('.chapter-editor button[aria-pressed=true]').textContent,new RegExp(zh.chapterConclusion));
    await click('2. '+zh.chapterEvidence+' · 0s');
    await click(zh.editPart+' · '+zh.chapterScript);await fill(zh.editInstruction,'根据章节标题和大纲起草口播，不补造事实');
    const assist=document.querySelector('.chapter-editor .part-assistant'),modelSelect=assist.querySelector('select');
    await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value').set.call(modelSelect,JSON.stringify(['test','text']));modelSelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
    assert.equal(button(zh.editGenerate).disabled,false);await click(zh.editGenerate);
    assert.equal(editRequests.at(-1).source,'');assert.equal(JSON.parse(editRequests.at(-1).context).chapter,zh.chapterEvidence);await click(zh.editApply);
    await fill(zh.chapterScript,'本章证据可以单独修改。');await click(zh.saveStoryboard);
    saved=store.read().projects[0].storyboards.at(-1);assert.equal(saved.chapters[1].script,'本章证据可以单独修改。');assert.equal(saved.chapters[0].script,'');
    await click(zh.addShot);
    for(const [label,value] of [[zh.shotTitle,'Evidence shot'],[zh.visualIntent,'Evidence diagram'],[zh.shotPrompt,'Blue evidence diagram']]){
      const el=[...document.querySelectorAll('.shot-card label.field')].find(l=>l.firstChild?.textContent===label).querySelector('input,textarea');
      await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?dom.window.HTMLInputElement.prototype:dom.window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
    }
    await click(zh.saveStoryboard);saved=store.read().projects[0].storyboards.at(-1);assert.equal(saved.shots[0].chapterId,saved.chapters[1].id);
    const chapterSelect=[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===zh.chapterSelect).querySelector('select');assert.equal(chapterSelect.options.length,4);
    await click('3. '+zh.createMedia);assert.equal(document.querySelectorAll('.shot-card:not([hidden])').length,1);assert.ok(button(zh.renderChapter));
    await click('4. '+zh.longExport);assert.match(document.querySelector('.render-readiness').textContent,new RegExp(zh.CHAPTER_INCOMPLETE));assert.equal(button(zh.renderVideo).matches(':disabled'),true);assert.equal(button(zh.approveRevision),undefined);assert.equal(button(zh.export).disabled,true);
    await click('2. '+zh.longStoryboard);await fill(zh.chapterScript,'尚未保存的章节改动');await click('3. '+zh.createMedia);await click('2. '+zh.longStoryboard);
    assert.equal([...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===zh.chapterScript).querySelector('textarea').value,'尚未保存的章节改动');
    return;
  }
  if(format==='video-script'){
    await click('2. '+zh.createStoryboard);
    assert.equal(document.querySelector('[aria-current=step]').textContent,'2. '+zh.createStoryboard)
    await click(zh.addShot)
    async function fillShot(label,value){
      const el=[...document.querySelectorAll('.shot-card label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,textarea')
      assert.ok(el,label)
      await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?dom.window.HTMLInputElement.prototype:dom.window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}))})
    }
    await fillShot(zh.shotTitle,'Opening');await fillShot(zh.visualIntent,'A blue diagram');await fillShot(zh.shotPrompt,'Slow pan over the diagram')
    await fillShot(zh.narration,'First narrated question');await fillShot(zh.shotSubtitle,'A question')
    await fill(zh.write,'Unsaved changes while editing shots')
    await click(zh.saveStoryboard)
    assert.equal(document.querySelector('.editor').value,'Unsaved changes while editing shots')
    assert.equal(store.read().projects[0].storyboards.length,1)
    await click(zh.saveDraft)
    assert.match(document.body.textContent,new RegExp(zh.STORYBOARD_REQUIRED))
    await click(zh.saveStoryboard)
    assert.equal(store.read().projects[0].storyboards.length,2)
    await click(zh.addShot)
    const shots=[...document.querySelectorAll('.shot-card')];assert.equal(shots.length,2)
    await act(async()=>shots[1].querySelector('button[aria-label^="'+zh.moveUp+'"]').click())
    assert.equal(document.querySelectorAll('.shot-card')[1].querySelector('input').value,'Opening')
    await act(async()=>document.querySelector('.shot-card .actions button:last-child').click())
    await click(zh.saveStoryboard)
    assert.equal(store.read().projects[0].storyboards.at(-1).shots.length,1)
    const beforeTemplate=structuredClone(store.read().projects[0].storyboards.at(-1).shots);
    await click(zh.applyTemplate+' · '+zh.templateTrend);
    assert.equal(document.querySelectorAll('.template-card').length,3);
    await click('3. '+zh.createMedia);assert.ok(button(zh.generateImage).matches(':disabled'));
    await click('2. '+zh.createStoryboard);await click(zh.saveStoryboard);
    assert.deepEqual(store.read().projects[0].storyboards.at(-1).template,{id:'ai-deep-dive',version:1});
    assert.deepEqual(store.read().projects[0].storyboards.at(-1).shots,beforeTemplate);

  }
  if(format==='video-script'){
    const current=store.read().projects[0];mutate('project.storyboard',{identityId,id:projectId,baseRevision:current.revisions.at(-1).id,basePlan:current.plans.at(-1).id,baseStoryboard:current.storyboards.at(-1).id,storyboard:{...current.storyboards.at(-1),shots:[...current.storyboards.at(-1).shots,{...current.storyboards.at(-1).shots[0],id:'second-shot',title:'Second shot'}]}});await click(zh.refresh);
    let stops=0;const track={stop(){stops++},addEventListener(){}};Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[track]}),enumerateDevices:async()=>[]}});
    const previousRecorder=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');Object.defineProperty(globalThis,'MediaRecorder',{configurable:true,value:class{static isTypeSupported(){return true}constructor(){this.mimeType='audio/mp4';this.state='inactive'}start(){this.state='recording'}stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['test'])});this.onstop?.()})}}});t.after(()=>{if(previousRecorder)Object.defineProperty(globalThis,'MediaRecorder',previousRecorder);else delete globalThis.MediaRecorder});
    dom.window.HTMLMediaElement.prototype.pause=function(){};dom.window.HTMLMediaElement.prototype.play=async function(){};
    await click('3. '+zh.createMedia);await click('2. Second shot');
    const provider=document.querySelector('#creator-media-provider');assert.doesNotMatch(provider.textContent,/AIAI/);
    const gatewaySelect=provider.querySelector('select');assert.equal(gatewaySelect.options.length,2);
    assert.equal(provider.querySelector('input[type=password]').placeholder,zh.gatewayKeySaved);
    await act(async()=>{gatewaySelect.value='cloud';gatewaySelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});
    assert.equal(provider.querySelector('input[type=password]').value,'');assert.ok(provider.querySelector('input[type=password]').closest('details'));assert.equal(provider.querySelectorAll('select').length,3);
    await act(async()=>[...provider.querySelectorAll('button')].find(b=>b.textContent===zh.save).click());
    assert.equal(gatewayMode,'cloud');assert.match(provider.querySelector('summary').textContent,new RegExp(zh.cloudGatewayUnavailable));
    await act(async()=>{gatewaySelect.value='custom';gatewaySelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});
    assert.equal(provider.querySelector('input[type=password]').placeholder,zh.gatewayKeySaved);
    await act(async()=>[...provider.querySelectorAll('button')].find(b=>b.textContent===zh.save).click());assert.equal(gatewayMode,'custom');
    const second=document.querySelector('[data-shot-id="second-shot"]');
    assert.equal(second.hidden,false);assert.equal(document.querySelectorAll('.shot-card:not([hidden])').length,1);
    const imageButton=[...second.querySelectorAll('button')].find(b=>b.textContent===zh.generateImage);
    assert.ok(imageButton.matches(':disabled'));assert.equal(imageRequest,undefined);
    assert.ok(imageButton.closest('.prompt-generation'));assert.match(imageButton.closest('.prompt-generation').previousElementSibling.textContent,new RegExp(zh.shotPrompt));
    const consent=second.querySelector('.prompt-generation input[type=checkbox]');await act(async()=>consent.click());
    await act(async()=>imageButton.click());assert.equal(imageRequest.kind,'image');assert.equal(imageRequest.slot,'second-shot');assert.equal(imageRequest.prompt,'Slow pan over the diagram');
    await act(async()=>[...second.querySelectorAll('button')].find(b=>b.textContent===zh.ownVoice).click());
    assert.equal(second.querySelector('.voice-studio'),document.querySelector('.voice-studio'));
    assert.equal(document.querySelectorAll('.voice-studio').length,1);
    await click(zh.startRecording);assert.match(document.body.textContent,new RegExp(zh.recordingNow));assert.ok(button(zh.renderVideo).matches(':disabled'));
    await act(async()=>{navigation.chat();root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null}))});assert.ok(stops>0);assert.match(document.body.textContent,new RegExp(zh.recordingTake));await act(async()=>{navigation.open('creator');root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null}))});
    await click(zh.saveRecording);assert.equal(recordingImport.slot,'second-shot');assert.equal(recordingImport.recorded,true);assert.equal(media.assets.length,1);
    const adopt=document.querySelector('.voice-studio button[aria-pressed=false]');assert.ok(adopt);await act(async()=>adopt.click());
    const offset=[...document.querySelectorAll('.voice-alignment label.field')].find(l=>l.firstChild?.textContent===zh.voiceOffset).querySelector('input');await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(offset,'0.4');offset.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await click(zh.saveAlignment);assert.equal(media.bindings['second-shot'].voiceTiming.offset,.4);
    const renderKey=contentKey(store.read().projects[0]);media.currentRecipe='render-fixture';
    for(const [id,created] of [['old-render','2026-11-14T12:00:00Z'],['new-render','2026-11-14T12:01:00Z']])media.assets.push({id,kind:'render',slot:'render',key:renderKey,recipe:'render-fixture',duration:61,created,mime:'video/mp4'});
    await click('4. '+zh.createExport);
    const musicSection=[...document.querySelectorAll('.library-columns>section')].find(e=>e.textContent.includes(zh.musicLibrary));
    await act(async()=>[...musicSection.querySelectorAll('button')].find(b=>b.textContent===zh.useInVideo).click());assert.equal(media.music,'library-music');
    assert.match(document.querySelector('.render-candidate[data-latest=true]').textContent,/new-rend/);assert.equal(document.querySelector('.render-history').open,false);assert.equal(document.querySelectorAll('.render-history .render-candidate').length,1);
    assert.match(document.querySelector('.render-candidate[data-latest=true]').textContent,new RegExp(zh.renderOutdated));
    const logoSection=[...document.querySelectorAll('.library-columns>section')].find(e=>e.textContent.includes(zh.logoLibrary));
    await act(async()=>[...logoSection.querySelectorAll('button')].find(b=>b.textContent===zh.useInVideo).click());assert.equal(media.logo.assetId,'library-logo');
    const position=document.querySelector('.logo-settings select');await act(async()=>{position.value='top-left';position.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});assert.equal(media.logo.position,'top-left');

  }
  if(format==='article'){
    await click('2. '+zh.createLayout);
    await fill(zh.pageTitle,'公众号标题');await fill(zh.pageBody,'公众号段落与来源。');await click(zh.saveLayout);
    assert.equal(store.read().projects[0].layouts[0].pages[0].body,'公众号段落与来源。');
    await fill(zh.pageBody,'未保存的段落');await click(zh.refresh);
    assert.ok([...document.querySelectorAll('textarea')].some(e=>e.value==='未保存的段落'));
    assert.equal(button(zh.previewArticle).matches(':disabled'),true);
    await click(zh.saveLayout);assert.equal(store.read().projects[0].layouts.length,2);
  }
  await click('4. '+zh.createExport);
  for(const label of [zh.checkFacts,zh.checkSources,zh.checkVoice]){
    const checkbox=[...document.querySelectorAll('label.check')].find(l=>l.textContent===label).querySelector('input')
    await act(async()=>checkbox.click())
  }
  await click(zh.approveRevision)
  assert.equal(button(zh.export).disabled,false)
  assert.equal(store.read().projects[0].reviews.length,1)
  await click('1. '+zh.createDraft);
  if(format==='video-script'){
    const original='开头。这里需要修改。结尾。',fragment='这里需要修改';await fill(zh.write,original);
    const editor=document.querySelector('.editor');await act(async()=>{editor.focus();editor.setSelectionRange(original.indexOf(fragment),original.indexOf(fragment)+fragment.length);editor.dispatchEvent(new dom.window.MouseEvent('mouseup',{bubbles:true}));document.dispatchEvent(new dom.window.Event('selectionchange',{bubbles:true}))});
    await click(zh.editPart+' · '+zh.write);await click(zh.editShorter);
    const picker=document.querySelector('.part-assistant select');await act(async()=>{picker.value=JSON.stringify(['test','text']);picker.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});
    const revisionCount=store.read().projects[0].revisions.length;await click(zh.editGenerate);
    assert.equal(editRequests.at(-1).source,fragment);assert.equal(editRequests.at(-1).field,'draft');
    await click(zh.editApply);assert.equal(editor.value,original.replace(fragment,'更清楚的表达'));assert.equal(store.read().projects[0].revisions.length,revisionCount);
    await click(zh.editGenerate);await fill(zh.write,'手动更新后的文字');assert.equal(button(zh.editApply).disabled,true);assert.match(document.body.textContent,new RegExp(zh.editStale));
    await click(zh.editDiscard);holdEdit=true;await click(zh.editGenerate);await click('2. '+zh.createStoryboard);assert.equal(editSignal.aborted,true);
    await act(async()=>resolveEdit());await click('1. '+zh.createDraft);assert.equal(editor.value,'手动更新后的文字');assert.equal(button(zh.editApply),undefined);
    assert.equal(document.querySelector('.editor'),editor); // Step switches preserve the editor and unsaved text.
  }
  await fill(zh.write,'Changed after approval')
  assert.equal(button(zh.export).disabled,true)
  await click(zh.saveDraft)
  assert.equal(button(zh.export).disabled,true)
  assert.equal(document.querySelector('[aria-current=step]').textContent,'1. '+(format.startsWith('x-')?zh.xDraft:format==='youtube-video'?zh.longDraft:zh.createDraft))
  assert.equal(store.read().projects[0].id,projectId)
})

}

import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts';
import {createNavigation} from '../packages/joyhouse-ui/src/navigation.ts';
import {zh,en} from '../packages/joyhouse-dsh-creator/src/client/locales.ts';

test('episode workbench generates two independent candidates, edits raw records and offers graphic/publication branches',async t=>{
 assert.deepEqual(Object.keys(zh).sort(),Object.keys(en).sort());
 const store=new CreatorStore(':memory:');t.after(()=>store.close());
 const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()});
 const profile={name:'Reference demo',platform:'X',positioning:'Technology',audience:'Readers',tone:'Professional',boundaries:'No invented facts',style:''};
 const identityId=mutate('identity.save',{profile}).id;
 const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'}),old=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true})){
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url));
 const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React;
 let registration;window.__ModuleLoader__={load(value){registration=value;}};
 await import('../packages/joyhouse-dsh-creator/lib/client.js?episode-workbench-test');
 const plugin=registration.factory(require),slots=[],navigation=createNavigation(),requests=[];
 let holdJobs=false;
 const rpc={async call(channel,endpoint,{method,params}){requests.push(method);try{if(method==='job.cancel'){store.finish(params.id,'cancelled','','CANCELLED');return {ok:true,value:{id:params.id}};}if(method==='job.start'){const r=store.mutate(method,params);if(!holdJobs)store.finish(r.id,'completed','Candidate for '+store.read().projects.find(p=>p.id===params.projectId).videoPlatform,'');return {ok:true,value:r};}return {ok:true,value:method==='state'?store.read():method==='models'?[{provider:'test',model:'text',providerName:'Test',name:'Text'}]:method==='media.state'?{version:0,assets:[],jobs:[],bindings:{},music:null,volume:.12}:method==='media.config'?{mode:'custom',baseUrl:'https://example.com/v1',configured:false}:method==='media.tools'?{ffmpeg:false,tts:false}:method==='media.library.list'||method==='media.episode.list'?[]:store.mutate(method,params)}}catch(e){return {ok:false,error:{message:e.message}}}}};
 plugin.apply({effect:fn=>fn(),locale:{register:()=>()=>{},bind:()=>key=>zh[key]},get:name=>name==='connection'?{rpc}:navigation,slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return()=>{};}}});
 const slot=slots.find(s=>s.options.name==='joyhouse.workspace'),root=createRoot(document.querySelector('#app'));
 t.after(async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,value]of old){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});
 navigation.open('creator');await act(async()=>root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null})));
 const visible=el=>!el.closest('[hidden]');
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text&&visible(b));
 const click=async text=>{const b=button(text);assert.ok(b,text);await act(async()=>b.click());};
 const field=label=>[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,textarea,select');
 async function fill(label,value){const el=field(label);assert.ok(el,label);const prototype=el.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;await act(async()=>{Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});}


 await click(zh.open);await click(zh.series);await click(zh.seriesDecisionTemplate);
 assert.ok(field(zh.seriesEpisodeTitle).value.includes('个人决策实验'));
 await fill(zh.exp_optionA,'Keep the current job');await fill(zh.exp_optionB,'Start a new project');
 await fill(zh.exp_expectations,'Others will approve');await fill(zh.exp_facts,'I have six months of runway');
 await fill(zh.round_input,'First original prompt');await fill(zh.round_output,'First original output');await fill(zh.round_judgment,'This answer repeated my assumption');
 await click(zh.seriesSave);
 const saved=store.read().series[0].revisions[0].seasons[0].episodes[0];assert.equal(saved.experiment.rounds[0].input,'First original prompt');assert.equal(saved.experiment.status,'planned');
 assert.equal(document.querySelectorAll('.episode-navigation button').length,5);
 await fill(zh.model,JSON.stringify(['test','text']));
 const consent=[...document.querySelectorAll('label.check')].find(el=>el.textContent.includes(zh.episodeDraftConsent)).querySelector('input');
 await act(async()=>consent.click());await click(zh.episodeGenerateBoth);
 assert.equal(store.read().projects.length,2);assert.equal(store.read().jobs.length,2);assert.ok(store.read().jobs.every(j=>j.status==='completed'&&!j.adopted));assert.ok(store.read().projects.every(p=>p.revisions.length===0));
 await click(zh.adoptDraft);assert.equal(store.read().projects.filter(p=>p.revisions.length).length,1,'Adopting one candidate does not overwrite the other platform');
 await click(zh['xiaohongshu']);
 assert.equal(store.read().projects.length,3);assert.equal(store.read().projects[2].format,'xiaohongshu');
 assert.ok(document.querySelector('.creation-workspace'));assert.equal(document.querySelector('.creator > .body > nav'),null);
 await click(zh.publicationPrep);
 assert.equal(document.querySelector('.episode-navigation [aria-current=page]').textContent,zh.publicationPrep);
 const editButtons=[...document.querySelectorAll('button')].filter(b=>b.textContent===zh.publicationEdit&&!b.closest('[hidden]'));
 await act(async()=>editButtons[2].click());
 assert.ok(document.querySelector('.publication-editor'));
 await fill(zh.pub_title,'A graphic experiment');await fill(zh.pub_pinnedComment,'What would you ask?');await click(zh.publicationSave);
 assert.equal(store.read().projects[2].publications.at(-1).pinnedComment,'What would you ask?');assert.equal(store.read().projects[2].publications.at(-1).confirmed,false);
 assert.equal(button(zh.publicationPackage).disabled,true,'Incomplete experiment and unreviewed content cannot export');
 assert.ok([...document.querySelectorAll('.inline-ai')].some(b=>b.textContent.includes(zh.pub_pinnedComment)));
 await click(zh.experimentRecord);assert.equal(field(zh.exp_optionA).value,'Keep the current job');
 assert.ok(document.body.textContent.includes(zh.episodeAssets));
 holdJobs=true;await fill(zh.model,JSON.stringify(['test','text']));
 const again=[...document.querySelectorAll('label.check')].find(el=>el.textContent.includes(zh.episodeDraftConsent)).querySelector('input');
 await act(async()=>again.click());await click(zh.episodeGenerateBoth);
 assert.equal(store.read().jobs.length,3);assert.equal(store.read().jobs.at(-1).status,'running');
 await click(zh.episodeStopDrafts);assert.equal(store.read().jobs.at(-1).status,'cancelled');assert.equal(store.read().jobs.length,3,'Stopping does not submit the second platform');
});

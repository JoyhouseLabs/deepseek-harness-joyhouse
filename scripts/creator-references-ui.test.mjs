import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts';
import {createNavigation} from '../packages/joyhouse-ui/src/navigation.ts';
import {zh,en} from '../packages/joyhouse-dsh-creator/src/client/locales.ts';

test('reference UI paginates, retains cross-page selection, searches, adds own material and opens explicit web searches',async t=>{
 assert.deepEqual(Object.keys(zh).sort(),Object.keys(en).sort());
 const store=new CreatorStore(':memory:');t.after(()=>store.close());
 const mutate=(method,data)=>store.mutate(method,{...data,version:store.read().version,operationId:randomUUID()});
 const profile={name:'Reference demo',platform:'X',positioning:'Technology',audience:'Readers',tone:'Professional',boundaries:'No invented facts',style:''};
 const identityId=mutate('identity.save',{profile}).id;
 for(let i=0;i<23;i++)mutate('reference.add',{identityId,title:`Reference ${i}`,content:`Text ${i} ${i===0?'Special full-text keyword':''}`,url:i===1?'https://example.com/research':'',ownership:i%2?'own':'reference'});
 const other=mutate('identity.save',{profile:{...profile,name:'Other'}}).id;
 mutate('reference.add',{identityId:other,title:'Foreign private source',content:'Special full-text keyword',url:'',ownership:'own'});
 const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'}),old=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true})){
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url));
 const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React;
 let registration;window.__ModuleLoader__={load(value){registration=value;}};
 await import('../packages/joyhouse-dsh-creator/lib/client.js?references-test');
 const plugin=registration.factory(require),slots=[],navigation=createNavigation(),requests=[];
 const rpc={async call(channel,endpoint,{method,params}){requests.push(method);try{return {ok:true,value:method==='state'?store.read():method==='models'?[]:store.mutate(method,params)}}catch(e){return {ok:false,error:{message:e.message}}}}};
 plugin.apply({effect:fn=>fn(),locale:{register:()=>()=>{},bind:()=>key=>zh[key]},get:name=>name==='connection'?{rpc}:navigation,slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return()=>{};}}});
 const slot=slots.find(s=>s.options.name==='joyhouse.workspace'),root=createRoot(document.querySelector('#app'));
 t.after(async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,value]of old){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});
 navigation.open('creator');await act(async()=>root.render(h(slot.component,{...slot.options.inject(),navigation,state:navigation.getSnapshot(),controls:null})));
 const visible=el=>!el.closest('[hidden]');
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text&&visible(b));
 const click=async text=>{const b=button(text);assert.ok(b,text);await act(async()=>b.click());};
 const field=label=>[...document.querySelectorAll('label.field')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,textarea,select');
 async function fill(label,value){const el=field(label);assert.ok(el,label);const prototype=el.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;await act(async()=>{Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});}
 const items=()=>[...document.querySelectorAll('.reference-item')];
 await click(zh.open);await click(zh.references);
 assert.equal(items().length,10);assert.match(items()[0].textContent,/Reference 22/);
 assert.equal(document.querySelector('.reference-analysis > details').open,false);
 await act(async()=>items()[0].querySelector('input[type=checkbox]').click());
 await click(zh.refNext);assert.match(items()[0].textContent,/Reference 12/);await act(async()=>items()[0].querySelector('input[type=checkbox]').click());
 assert.match(document.querySelector('.reference-selection').textContent,/2\/10/);
 await fill(zh.refLocalSearch,'Special full-text');assert.equal(items().length,1);assert.match(items()[0].textContent,/Reference 0/);assert.doesNotMatch(document.body.textContent,/Foreign private source/);
 await fill(zh.refLocalSearch,'https://example.com');assert.equal(items().length,1);assert.match(items()[0].textContent,/Reference 1/);
 await fill(zh.refLocalSearch,'No such source');assert.equal(items().length,0);await click(zh.refClearFilters);
 await fill(zh.refFilter,'selected');assert.equal(items().length,2);assert.ok(items().every(r=>r.querySelector('input').checked));
 await fill(zh.refFilter,'all');await fill(zh.refSort,'oldest');assert.match(items()[0].textContent,/Reference 0/);
 await click(zh.addReference);await fill(zh.referenceTitle,'My interview notes');await fill(zh.sourceText,'My original material');await fill(zh.ownership,'own');
 await fill(zh.refLocalSearch,'No match');assert.equal(field(zh.sourceText).value,'My original material');
 const form=document.querySelector('#creator-add-reference form');await act(async()=>form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
 assert.equal(store.read().references.at(-1).ownership,'own');assert.equal(store.read().references.at(-1).title,'My interview notes');assert.match(items()[0].textContent,/My interview notes/);assert.equal(field(zh.refLocalSearch).value,'');
 assert.equal(field(zh.sourceText).value,'');assert.match(document.querySelector('.reference-selection').textContent,/2\/10/);
 // Async file import preserves later edits, then a subsequent import succeeds.
 let resolveText;const fileInput=form.querySelector('input[type=file]');
 Object.defineProperty(fileInput,'files',{value:[{name:'notes.md',size:10,text:()=>new Promise(resolve=>{resolveText=resolve;})}],configurable:true});
 await act(async()=>fileInput.dispatchEvent(new dom.window.Event('change',{bubbles:true})));
 await fill(zh.sourceText,'Keep this newer edit');await act(async()=>resolveText('Older file content'));
 assert.equal(field(zh.sourceText).value,'Keep this newer edit');assert.ok(document.body.textContent.includes(zh.refImportChanged));
 Object.defineProperty(fileInput,'files',{value:[{name:'notes.md',size:10,text:async()=> 'Imported Markdown text'}],configurable:true});
 await act(async()=>fileInput.dispatchEvent(new dom.window.Event('change',{bubbles:true})));
 assert.equal(field(zh.sourceText).value,'Imported Markdown text');assert.equal(field(zh.referenceTitle).value,'notes.md');
 await click(zh.refNext);assert.equal(field(zh.sourceText).value,'Imported Markdown text');
 await click(zh.refFindOnline);const before=requests.length;
 await fill(zh.refWebQuery,'AI site:openai.com & research');const link=document.querySelector('.reference-search-link');
 assert.equal(new URL(link.href).searchParams.get('q'),'AI site:openai.com & research');assert.equal(link.target,'_blank');assert.equal(requests.length,before,'Typing a web query must not fetch or send source data');
 await fill(zh.refSearchEngine,'google');assert.equal(new URL(document.querySelector('.reference-search-link').href).hostname,'www.google.com');
 await click(zh.refPasteFound);assert.equal(field(zh.sourceText).value,'Imported Markdown text');
 await click(zh.refClearSelection);assert.match(document.querySelector('.reference-selection').textContent,/0\/10/);
 for(const item of items())await act(async()=>item.querySelector('input[type=checkbox]').click());
 assert.match(document.querySelector('.reference-selection').textContent,/10\/10/);
 await click(zh.refPrevious);assert.ok(items().every(item=>item.querySelector('input[type=checkbox]').disabled));

});

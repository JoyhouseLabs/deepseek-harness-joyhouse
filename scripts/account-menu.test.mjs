import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'

test('packaged product menu uses Joyhouse auth, feedback, errors and cancellation through native bridge',async t=>{
 const dom=new JSDOM('<div id="app"></div><button id="outside">Outside</button>',{url:'http://127.0.0.1:3081/',referrer:'http://127.0.0.1:1420/'})
 const previous=new Map();let cleanup=async()=>{}
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
 }
 t.after(async()=>{await cleanup();dom.window.close();for(const[k,d]of previous)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]})
 let phase='signed-out',gateway='unavailable',fail=false,browserApproval=false;const calls=[]
 const parent={postMessage(message,origin){
  calls.push(message.method);assert.equal(origin,'http://127.0.0.1:1420');assert.equal(Object.hasOwn(message,'token'),false)
  if(message.method==='start')phase='pending';if(message.method==='logout')phase='signed-out'
  if(message.method==='sync-gateway')gateway='ready'
  const reply={source:'joyhouse-desktop-account',type:'joyhouse://account/response',id:message.id,ok:!fail,value:{phase,...(browserApproval?{browserApproval:true}:{code:'ABCDEF12'}),displayName:'Synthetic',...(phase==='active'?{gateway}:{})}}
  queueMicrotask(()=>window.dispatchEvent(new window.MessageEvent('message',{origin,source:parent,data:reply})))
 }}
 Object.defineProperty(window,'parent',{value:parent})
 const require=createRequire(new URL('../packages/joyhouse-dsh-workbench/package.json',import.meta.url))
 const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React
 let registration;window.__ModuleLoader__={load(v){registration=v}}
 await import('../packages/joyhouse-dsh-workbench/lib/client.js?account-test')
 const plugin=registration.factory(require),slots=[]
 plugin.apply({locale:{register:()=>()=>{},bind:()=>k=>k},effect:fn=>fn(),provide(){},configForms:{get:()=>({})},layout:{selectPanel(){},panelInfo:{getSnapshot:()=>({activePanelId:null}),subscribe:()=>()=>{}}},slots:{inject:(_n,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return()=>{}}}})
 const menu=slots.find(s=>s.options.name==='settings.launcher');assert.equal(menu.options.priority,-100)
 const root=createRoot(document.querySelector('#app'));cleanup=()=>act(async()=>root.unmount());let settings=0
 await act(async()=>root.render(h(menu.component,{...menu.options.inject(),wide:true,openSettings:()=>settings++,openOnboarding(){},settingsOpen:false})))
 const click=async text=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert.ok(b,text);assert.equal(b.disabled,false);await act(async()=>b.click())}
 assert.deepEqual(calls,['status'])
 await click('accountMore');await click('accountLogin');assert.match(document.body.textContent,/ABCDEF12/)
 assert.ok(calls.includes('start'));await click('accountCancel');assert.ok(calls.includes('logout'))
 browserApproval=true
 await click('accountLogin');assert.match(document.body.textContent,/accountBrowserInstructions/)
 assert.doesNotMatch(document.body.textContent,/ABCDEF12/)
 await click('accountReopen');assert.equal(calls.at(-1),'reopen')
 await click('accountCancel')
 await click('accountFeedback');assert.ok(calls.includes('feedback'))
 fail=true;await click('accountFeedback');assert.ok(document.querySelector('[role="alert"]'))
 fail=false;await click('accountSettings');assert.equal(settings,1);assert.equal(document.querySelector('[role="dialog"]'),null)
 await click('accountMore');await act(async()=>document.querySelector('#outside').dispatchEvent(new window.Event('pointerdown',{bubbles:true})))
 assert.equal(document.querySelector('[role="dialog"]'),null)
 phase='active'
 const accountToggle=document.querySelector('button[aria-label="accountMenu"]')
 const labels=['accountSettings','accountFeedback','accountManage','accountLogout']
 for (const gatewayState of ['ready','error','unavailable']) {
   gateway=gatewayState
   await act(async()=>accountToggle.click())
   const dialog=document.querySelector('[role="dialog"]')
   assert.deepEqual([...dialog.querySelectorAll('button')].map(button=>button.textContent),labels)
   assert.equal(dialog.textContent,labels.join(''))
   await act(async()=>accountToggle.click())
 }
 phase='signed-out'
 const card=slots.find(s=>s.options.name==='settings.models.provider-card'&&s.options.key==='llm-pi-ai')
 assert.ok(card)
 await act(async()=>root.render(h(card.component,{...card.options.inject(),provider:{provider:'joyhouse',displayName:'JoyHouse Gateway'},configured:false})))
 await click('accountGatewaySignIn')
 assert.match(document.body.textContent,/accountBrowserInstructions/)
 assert.doesNotMatch(document.body.textContent,/ABCDEF12/)
 phase='active'
 await click('accountReopen')
 assert.match(document.body.textContent,/accountGatewayUnavailable/)
 await click('accountGatewayClaim')
 assert.equal(calls.at(-1),'sync-gateway')
 assert.match(document.body.textContent,/accountGatewayAuthorized/)
 assert.equal([...document.querySelectorAll('button')].some(b=>b.textContent==='accountGatewayClaim'),false)
 await act(async()=>root.render(h(card.component,{...card.options.inject(),provider:{provider:'custom',displayName:'Custom'},configured:false})))
 assert.doesNotMatch(document.body.textContent,/accountGateway/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import { createNavigation } from '../packages/joyhouse-ui/lib/navigation.js'

test('enterprise plugin keeps unsaved inputs and requires saved plan plus explicit confirmation', async t => {
  const dom = new JSDOM('<!doctype html><div id="app"></div>', {url:'http://127.0.0.1/'})
  const originals = new Map()
  for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})) {
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  let cleanup=async()=>{}
  t.after(async()=>{await cleanup();dom.window.close();for(const [key,d] of originals){if(d)Object.defineProperty(globalThis,key,d);else delete globalThis[key]}})
  const require=createRequire(new URL('../packages/joyhouse-dsh-workbench/package.json',import.meta.url))
  const React=require('react'), {createRoot}=require('react-dom/client'), {act,createElement:h}=React
  let registration, dictionaries
  window.__ModuleLoader__={load:r=>{registration=r}}
  await import('../packages/joyhouse-dsh-workos/lib/client.js?workos-ui-test')
  const plugin=registration.factory(require), slots=[], navigation=createNavigation(), calls=[]
  let tasks=[]
  const connection={rpc:{call:async(_target,_method,payload)=>{
    calls.push(payload.method)
    let value
    if(payload.method==='list')value={tasks,connection:{configured:true,origin:'https://enterprise.invalid'}}
    if(payload.method==='save'){value={id:'00000000-0000-4000-8000-000000000001',revision:1,phase:'draft',plan:payload.params.plan};tasks=[value]}
    if(payload.method==='submit'){tasks=[{...tasks[0],revision:2,phase:'submitted'}];value={id:tasks[0].id,run:{status:'running',progress:{summary:'Synthetic'}},artifacts:[],reviews:[]}}
    return {ok:true,value}
  }}}
  plugin.apply({effect:fn=>fn(),locale:{register:(_name,dict)=>{dictionaries=dict;return()=>{}},bind:()=>key=>dictionaries.zh[key]},get:name=>name==='joyhouseNavigation'?navigation:connection,
    slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return()=>{}}}})
  const panel=slots.find(x=>x.options.name==='joyhouse.workspace')
  function Frame(){const state=React.useSyncExternalStore(navigation.subscribe,navigation.getSnapshot);return h(panel.component,{...panel.options.inject(),navigation,state,controls:null})}
  const root=createRoot(document.querySelector('#app'));cleanup=()=>act(async()=>root.unmount())
  await act(async()=>{navigation.open('workos');root.render(h(Frame))})
  const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text)
  await act(async()=>button('新建调研').click())
  async function fill(element,value){await act(async()=>{Object.getOwnPropertyDescriptor(element.tagName==='INPUT'?window.HTMLInputElement.prototype:window.HTMLTextAreaElement.prototype,'value').set.call(element,value);element.dispatchEvent(new window.Event('input',{bubbles:true}))})}
  const fields=[...document.querySelectorAll('fieldset input, fieldset textarea')]
  for(const [i,value] of ['合成调研','research','明确目标','https://example.org/','检查来源','每个结论带引用'].entries())await fill(fields[i],value)
  assert.equal(button('确认并提交').disabled,true)
  await act(async()=>navigation.chat())
  await act(async()=>navigation.open('workos'))
  assert.equal(document.querySelector('fieldset input'),fields[0])
  assert.equal(fields[0].value,'合成调研')
  assert.equal(calls.includes('submit'),false)
  await act(async()=>button('保存草稿').click())
  assert.ok(calls.includes('save'))
  assert.equal(button('确认并提交').disabled,true)
  await act(async()=>document.querySelector('input[type=checkbox]').click())
  assert.equal(button('确认并提交').disabled,false)
  await act(async()=>button('确认并提交').click())
  assert.equal(calls.filter(x=>x==='submit').length,1)
  assert.equal(document.querySelector('fieldset').disabled,true)
  assert.equal(button('验收通过').disabled,true)
})

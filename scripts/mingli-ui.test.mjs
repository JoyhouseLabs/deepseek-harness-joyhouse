import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import { createNavigation } from '../packages/joyhouse-ui/src/navigation.ts'
import { en,zh } from '../packages/joyhouse-dsh-mingli/src/client/locales.ts'
test('Mingli UI: explicit actions, separate entries, retained drafts/results, cancellation and safe text',async t=>{
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort())
  const dom=new JSDOM('<div id="app"></div>',{url:'http://127.0.0.1:9000/'})
  const old=new Map()
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true})){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  const require=createRequire(new URL('../packages/joyhouse-dsh-knowledge/package.json',import.meta.url))
  const React=require('react'),{createRoot}=require('react-dom/client'),{act,createElement:h}=React
  let registration;window.__ModuleLoader__={load(value){registration=value}}
  await import('../packages/joyhouse-dsh-mingli/lib/client.js?ui-test')
  const plugin=registration.factory(require),slots=[],navigation=createNavigation(),calls=[]
  let release,nextError,complete=false,holdChart=false,releaseChart
  const rpc={async call(channel,endpoint,{method,params},signal){
    assert.equal(channel,'/api');assert.equal(endpoint,'joyhouse-mingli/call');calls.push({method,params,signal})
    if(nextError){const message=nextError;nextError=null;return {ok:false,error:{code:'internal',message,details:{}}}}
    const c={schema_version:'1',chart:{bazi:'丙子 壬辰 乙酉 癸未',day_master:'乙'},calculation:{},engine:{}}
    if(method==='mingli_interpretation')return await new Promise(r=>{release=()=>r({ok:true,value:{schema_version:'1',status:complete?'completed':'failed',analysis:{schema_version:'1',kind:params.chart.kind,chart:c,evidence:[],limitations:[]},interpretation:complete?{summary:{text:'合成解读，不是事实断言。',evidence_ids:['test']},sections:[{title:'说明',text:'<script>untrusted</script>',evidence_ids:['test']}],reflection_questions:[],limitations:['仅供反思。']}:null,error:complete?null:{code:'model_timeout'}}})})
    if(holdChart&&method.endsWith('_chart')){holdChart=false;return await new Promise(resolve=>{releaseChart=()=>resolve({ok:true,value:c})})}
    return {ok:true,value:method==='status'?{configured:true,interpretation_available:true}:c}
  }}
  plugin.apply({effect:fn=>fn(),locale:{register:()=>()=>{},bind:()=>key=>zh[key]},get:name=>name==='connection'?{rpc}:navigation,
    slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{slots.push({options,component});return ()=>{}}}})
  const slot=slots.find(s=>s.options.name==='joyhouse.workspace'),action=slots.find(s=>s.options.name==='plugins.detail.actions')
  assert.equal(action.options.locale,'joyhouse.mingli')
  assert.ok(slots.every(s=>s.options.name!=='sidebar.footer.action'))
  const root=createRoot(document.querySelector('#app'))
  t.after(async()=>{await act(async()=>root.unmount());dom.window.close();for(const [k,v] of old){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}})
  function Frame(){const state=React.useSyncExternalStore(navigation.subscribe,navigation.getSnapshot);return h(React.Fragment,null,h(action.component,{...action.options.inject(),subject:{kind:'bundle',pkg:{name:'@joyhouse/dsh-mingli',installed:true,enabled:true}}}),h(slot.component,{...slot.options.inject(),navigation,state,controls:null,t:key=>zh[key]}))}
  assert.equal(action.component({...action.options.inject(),subject:{kind:'bundle',pkg:{name:'other',installed:true,enabled:true}}}),null)
  assert.equal(action.component({...action.options.inject(),subject:{kind:'bundle',pkg:{name:'@joyhouse/dsh-mingli',installed:false,enabled:true}}}),null)
  assert.equal(action.component({...action.options.inject(),subject:{kind:'bundle',pkg:{name:'@joyhouse/dsh-mingli',installed:true,enabled:false}}}),null)
  await act(async()=>root.render(h(Frame)))
  const buttons=()=>[...document.querySelectorAll('button')]
  async function click(text){const button=buttons().find(b=>b.textContent===text);assert.ok(button,text);await act(async()=>button.click())}
  async function fill(selector,value){const node=document.querySelector(selector);assert.ok(node,selector);await act(async()=>{Object.getOwnPropertyDescriptor(node instanceof dom.window.HTMLSelectElement?dom.window.HTMLSelectElement.prototype:node instanceof dom.window.HTMLTextAreaElement?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new dom.window.Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}))})}
  await click('打开命理')
  assert.equal(navigation.getSnapshot().active,'mingli')
  assert.equal(calls.length,0,'opening the plugin must not calculate or call AI')
  for(const city of ['北京时间（中国）','东京时间（日本）','巴黎时间（法国）','伦敦时间（英国）'])assert.ok([...document.querySelectorAll('[data-field=timezone] option')].some(o=>o.textContent===city))
  assert.doesNotMatch(document.body.textContent,/出生时的 UTC 时差/)
  await click('排盘');assert.match(document.body.textContent,/请检查出生时间/);assert.equal(calls.length,0)
  await fill('input[type=date]','1996-04-18')
  await fill('[data-field=birth-hour]','14');await click('排盘')
  assert.equal(calls.length,0,'hour alone must not submit an inferred minute')
  assert.match(document.body.textContent,/请选择分钟；整点请选择 00 分/)
  assert.equal(document.activeElement,document.querySelector('[data-field=birth-minute]'))
  assert.equal(document.querySelector('[data-field=birth-minute]').getAttribute('aria-invalid'),'true')
  await fill('[data-field=birth-minute]','6')
  holdChart=true;await click('排盘');assert.ok(buttons().find(b=>b.textContent==='排盘中…').matches(':disabled'));await act(async()=>releaseChart());assert.equal(calls.length,1);assert.equal(calls[0].method,'bazi_chart');assert.match(document.body.textContent,/丙子 壬辰 乙酉 癸未/)
  assert.equal(calls[0].params.chart.birth_input.calendar,'solar');assert.equal(calls[0].params.chart.birth_input.timezone,'Asia/Shanghai');assert.equal(calls[0].params.chart.birth_time,undefined)
  await act(async()=>navigation.open('creator'));await act(async()=>navigation.open('mingli'))
  assert.ok(document.querySelector('input[type=date]').value.startsWith('1996-04-18'))
  await click('紫微斗数');await click('排盘');assert.equal(calls.length,1,'Ziwei needs an explicit gender')
  await fill('[data-field=gender]','0');await click('排盘');assert.equal(calls[1].method,'ziwei_chart');assert.equal(calls[1].params.chart.options.leap,'next')
  await click('八字');assert.match(document.body.textContent,/丙子 壬辰 乙酉 癸未/)
  await click('生成 AI 解读 · DeepSeek');assert.equal(calls[2].params.consent,true);assert.equal(document.querySelector('fieldset').disabled,true)
  await click('取消请求');assert.equal(calls[2].signal.aborted,true);await act(async()=>release());assert.doesNotMatch(document.body.textContent,/AI 解读未完成/)
  await click('生成 AI 解读 · DeepSeek');await act(async()=>release());assert.match(document.body.textContent,/AI 解读未完成/);assert.match(document.body.textContent,/丙子 壬辰 乙酉 癸未/)
  await fill('input[type=date]','1996-04-19');assert.match(document.body.textContent,/输入已变化/)
  assert.equal(calls.filter(c=>c.method==='mingli_interpretation').length,2)
  await fill('[data-field=calendar]','lunar')
  assert.equal(document.querySelector('input[type=date]'),null)
  await fill('[data-field=lunar-year]','2023');await fill('[data-field=lunar-month]','2');await fill('[data-field=lunar-day]','1')
  assert.equal(document.querySelector('input[type=time]'),null,'no ambiguous native segmented clock')
  await fill('[data-field=birth-minute]','');await click('排盘');assert.match(document.body.textContent,/请选择分钟/)
  await fill('[data-field=birth-minute]','6')
  await act(async()=>document.querySelector('[data-field=leap-month]').click())
  await fill('[data-field=timezone]','Asia/Tokyo');await click('排盘')
  assert.deepEqual(calls.at(-1).params.chart.birth_input,{calendar:'lunar',year:2023,month:2,day:1,hour:14,minute:6,second:0,leap_month:true,timezone:'Asia/Tokyo'})
  nextError='invalid_lunar_date';await click('排盘');assert.match(document.body.textContent,/该农历日期或闰月不存在/)
  await fill('[data-field=calendar]','solar');assert.ok(document.querySelector('input[type=date]').value.startsWith('1996-04-19'))
  await fill('[data-field=timezone]','Europe/London');nextError='ambiguous_local_time';await click('排盘')
  assert.ok(document.querySelector('[data-field=occurrence]'))
  await fill('[data-field=occurrence]','earlier');await click('排盘');assert.equal(calls.at(-1).params.chart.birth_input.occurrence,'earlier')
  await fill('[data-field=timezone]','Europe/Paris');assert.equal(document.querySelector('[data-field=occurrence]'),null)
  complete=true
  await fill('[data-field=question]','先解释主要结构')
  await click('生成 AI 解读 · DeepSeek');await act(async()=>release())
  assert.equal(document.querySelector('[data-field=question]').value,'')
  assert.equal(document.querySelectorAll('.turn').length,1)
  assert.equal(document.querySelector('.assistant-message script'),null,'model text is never executed as markup')
  assert.ok(buttons().find(b=>b.textContent==='发送追问 · DeepSeek').disabled,'empty follow-up must not trigger a paid call')
  for(let i=1;i<=4;i++){
    await fill('[data-field=question]',`继续问题 ${i}`)
    assert.doesNotMatch(document.body.textContent,/输入已变化/,'typing a follow-up does not stale the chart')
    await click('发送追问 · DeepSeek')
    assert.equal(calls.at(-1).params.history.length,Math.min(i,3))
    assert.ok(calls.at(-1).params.history.at(-1).answer.includes('合成解读'))
    await act(async()=>release())
  }
  assert.equal(document.querySelectorAll('.turn').length,5,'display keeps full conversation while model context is bounded')
  complete=false
  await fill('[data-field=question]','失败后可重试的问题');await click('发送追问 · DeepSeek');await act(async()=>release())
  assert.equal(document.querySelectorAll('.turn').length,5)
  assert.equal(document.querySelector('[data-field=question]').value,'失败后可重试的问题')
  await click('发送追问 · DeepSeek');await click('取消请求');complete=true;await act(async()=>release())
  assert.equal(document.querySelectorAll('.turn').length,5,'cancelled completions cannot enter history')
  await click('紫微斗数');assert.equal(document.querySelectorAll('.turn').length,0)
  await click('八字');assert.equal(document.querySelectorAll('.turn').length,5)
  await fill('input[type=date]','1996-04-20')
  assert.match(document.body.textContent,/出生资料或解读语言已变化/)
  await click('生成 AI 解读 · DeepSeek');assert.equal(calls.at(-1).params.history,undefined);await act(async()=>release())
  assert.equal(document.querySelectorAll('.turn').length,1)
  const count=calls.length;await click('新对话');assert.equal(calls.length,count);assert.equal(document.querySelectorAll('.turn').length,0)

})

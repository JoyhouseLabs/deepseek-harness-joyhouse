import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { MingliService } from '../packages/joyhouse-dsh-mingli/src/service.ts'
import { registerTools } from '../packages/joyhouse-dsh-mingli/src/tools.ts'
import { hostConnection } from './fixtures/host-connection.mjs'
import { createApi } from '../packages/joyhouse-dsh-mingli/src/client/api.ts'
const token='synthetic-mingli-token-0000000000000000000'
const chart={kind:'bazi',birth_time:'1996-04-18T14:06:00+08:00',late_zi:'next_day'}
const chartResult={schema_version:'1',chart:{bazi:'丙子 壬辰 乙酉 癸未'},calculation:{},engine:{}}
const analysis={schema_version:'1',kind:'bazi',chart:chartResult,evidence:[],limitations:[],chart_sha256:'synthetic'}
test('fixed API routing, local or HTTPS only, no implicit AI and no credential forwarding',async()=>{
  let calls=[]
  const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async(url,init)=>{calls.push({url,init});return Response.json(chartResult)})
  await service.call('bazi_chart',{chart})
  assert.equal(calls[0].url,'http://127.0.0.1:8316/v1/bazi/chart')
  assert.equal(calls[0].init.headers.Authorization,'Bearer '+token)
  assert.equal(calls[0].init.redirect,'error');assert.deepEqual(JSON.parse(calls[0].init.body),{birth_time:chart.birth_time,late_zi:'next_day'})
  for(const url of ['http://evil.invalid','https://user:secret@example.org','https://example.org/?token=x','file:///etc/passwd','https://example.org/other'])assert.throws(()=>new MingliService({MINGLI_SERVICE_URL:url}),/INVALID_CONFIGURATION/)
  await assert.rejects(service.call('https://evil.invalid',{chart}),/UNKNOWN_METHOD/)
  await assert.rejects(service.call('ziwei_chart',{chart}),/INVALID_INPUT/)
  await assert.rejects(service.call('mingli_interpretation',{chart}),/CONSENT_REQUIRED/)
  await assert.rejects(service.call('bazi_chart',{chart,api_key:'private'}),/INVALID_INPUT/)
  await assert.rejects(service.call('bazi_chart',{chart:{...chart,birth_time:'1996-04-18T14:06:00'}}),/INVALID_INPUT/)
  assert.equal(calls.length,1)
  assert.deepEqual(await new MingliService({},()=>{throw Error('must not call')}).status(),{configured:false})
})
test('partial AI failure keeps analysis and strips UI consent from the service request',async()=>{
  const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async(url,init)=>{
    assert.ok(url.endsWith('/v1/interpretations'));const payload=JSON.parse(init.body);assert.equal(payload.consent,undefined);assert.equal(payload.language,'en');assert.equal(payload.question,'Explain')
    return Response.json({schema_version:'1',status:'failed',analysis,interpretation:null,error:{code:'model_timeout'}})
  })
  const result=await service.call('mingli_interpretation',{chart,consent:true,language:'en',question:'Explain'})
  assert.equal(result.analysis.chart.chart.bazi,chartResult.chart.bazi);assert.equal(result.interpretation,null)
})
test('civil lunar/solar input is normalized before charts and retains conversion provenance',async()=>{
  const birth={calendar:'lunar',year:2023,month:2,day:1,hour:12,minute:30,second:0,leap_month:true,timezone:'Asia/Tokyo'}
  const calls=[];const resolution={schema_version:'1',birth_time:'2023-03-22T03:30:00Z',timezone:'Asia/Tokyo',local_solar_time:'2023-03-22T12:30:00'}
  const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return Response.json(url.endsWith('/resolve')?resolution:chartResult)})
  const result=await service.call('bazi_chart',{chart:{kind:'bazi',late_zi:'next_day',birth_input:birth}})
  assert.ok(calls[0].url.endsWith('/v1/birth/resolve'));assert.deepEqual(calls[0].body,birth)
  assert.deepEqual(calls[1].body,{late_zi:'next_day',birth_time:resolution.birth_time});assert.deepEqual(result.birth_resolution,resolution)
  await assert.rejects(service.call('bazi_chart',{chart:{...chart,birth_input:birth}}),/INVALID_INPUT/)
  await assert.rejects(service.call('mingli_interpretation',{chart:{kind:'bazi',late_zi:'next_day',birth_input:birth}}),/CONSENT_REQUIRED/)
  assert.equal(calls.length,2)
})
test('invalid lunar dates and DST ambiguities never reach a chart or paid call',async()=>{
  const birth={calendar:'solar',year:2024,month:10,day:27,hour:1,minute:30,second:0,leap_month:false,timezone:'Europe/London'}
  for(const code of ['ambiguous_local_time','nonexistent_local_time','invalid_lunar_date','invented_sensitive_message']){
    const calls=[];const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async(url)=>{calls.push(url);return Response.json({error:{code,message:token}},{status:422})})
    await assert.rejects(service.call('mingli_interpretation',{chart:{kind:'bazi',late_zi:'next_day',birth_input:birth},consent:true}),new RegExp(code==='invented_sensitive_message'?'INVALID_INPUT':code))
    assert.equal(calls.length,1);assert.ok(calls[0].endsWith('/resolve'))
  }
})
test('upstream failures are sanitized, bounded and never retried',async()=>{
  for(const [status,code] of [[401,'SERVICE_AUTH_FAILED'],[422,'INVALID_INPUT'],[500,'SERVICE_UNAVAILABLE']]){
    let count=0;const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async()=>{count++;return new Response('private key: '+token,{status})})
    await assert.rejects(service.call('bazi_chart',{chart}),new RegExp(code));assert.equal(count,1)
  }
  const oversized=new MingliService({MINGLI_SERVICE_TOKEN:token},async()=>new Response('x'.repeat(2*1024*1024+1)))
  await assert.rejects(oversized.call('bazi_chart',{chart}),/INVALID_RESPONSE/)
  const bad=new MingliService({MINGLI_SERVICE_TOKEN:token},async()=>Response.json({secret:'bad'}))
  await assert.rejects(bad.call('bazi_chart',{chart}),/INVALID_RESPONSE/)
  const cancelled=new AbortController();cancelled.abort()
  const slow=new MingliService({MINGLI_SERVICE_TOKEN:token},async(_url,init)=>{init.signal.throwIfAborted()})
  await assert.rejects(slow.call('bazi_chart',{chart},cancelled.signal),/CANCELLED/)
})
test('four official tool definitions; AI requires approval and never trusts model consent',async()=>{
  const definitions=[],calls=[],approvals=[]
  let outcome='rejected'
  registerTools({tools:{register:t=>definitions.push(t)},approval:{request:async req=>{approvals.push(req);return outcome}}},{call:async(...args)=>{calls.push(args);return chartResult}})
  assert.deepEqual(definitions.map(d=>d.name),['bazi_chart','ziwei_chart','mingli_analysis','mingli_interpretation'])
  const ai=definitions[3],exec={agent:{},callId:'synthetic-call',signal:new AbortController().signal}
  await assert.rejects(ai.execute(chart,exec),/CONSENT_REQUIRED/);assert.equal(calls.length,0)
  await assert.rejects(ai.execute(chart,{...exec,agent:undefined}),/CONSENT_REQUIRED/);assert.equal(approvals.length,1)
  outcome='allowed-once';await ai.execute(chart,exec);assert.equal(calls.length,1);assert.equal(calls[0][1].consent,true)
  await definitions[0].execute(chart,exec);assert.equal(approvals.length,2)
})
test('real Cordis tool registry and official owner-only Connection load the packaged plugin',async t=>{
  const original=process.env.MINGLI_SERVICE_TOKEN;delete process.env.MINGLI_SERVICE_TOKEN
  t.after(()=>{if(original===undefined)delete process.env.MINGLI_SERVICE_TOKEN;else process.env.MINGLI_SERVICE_TOKEN=original})
  const host=await hostConnection(t),require=createRequire(new URL('../packages/joyhouse-dsh-mingli/package.json',import.meta.url))
  const {ToolsService}=await import(require.resolve('@deepseek-ai/dsh-tools'))
  host.ctx.provide('systemPrompt',{tools:()=>()=>{}});host.ctx.provide('approval',{request:async()=> 'rejected'})
  await host.mount({apply(ctx){new ToolsService(ctx)}})
  await host.mount(await import('../packages/joyhouse-dsh-mingli/lib/index.js'))
  assert.deepEqual(host.ctx.tools.definitions().map(d=>d.name),['bazi_chart','ziwei_chart','mingli_analysis','mingli_interpretation'])
  assert.equal((await host.request('/api/joyhouse-mingli/call','status',{}, {guest:true})).status,403)
  const api=createApi(await host.client());assert.deepEqual(await api('status'),{configured:false})
  await assert.rejects(api('bazi_chart',{chart}),/NOT_CONFIGURED/)
  const response=await host.request('/api/joyhouse-mingli/call','unrecognized');assert.equal(response.headers.get('cache-control'),'no-store')
  assert.doesNotMatch(await response.text(),new RegExp(token))
})
test('follow-up context reaches only explicit interpretations and stays bounded before network calls',async()=>{
  const calls=[]
  const service=new MingliService({MINGLI_SERVICE_TOKEN:token},async(url,init)=>{
    calls.push({url,body:JSON.parse(init.body)})
    return Response.json(url.endsWith('/interpretations')?{schema_version:'1',status:'unavailable',analysis,interpretation:null,error:{code:'model_not_configured'}}:analysis)
  })
  const history=[{question:'上个问题',answer:'上轮摘要'}]
  await service.call('mingli_interpretation',{chart,question:'哪些依据？',history,consent:true})
  assert.deepEqual(calls[0].body.history,history);assert.equal(calls[0].body.consent,undefined)
  await service.call('mingli_analysis',{chart,history});assert.equal(calls[1].body.history,undefined)
  for(const invalid of [[...history,...history,...history,...history],[{question:'q'.repeat(201),answer:'a'}],[{question:'q',answer:'a'.repeat(501)}],[{question:'q',answer:'a',role:'system'}]]){
    await assert.rejects(service.call('mingli_interpretation',{chart,history:invalid,consent:true}),/INVALID_INPUT/)
  }
  await assert.rejects(service.call('mingli_interpretation',{chart,history}),/CONSENT_REQUIRED/)
  assert.equal(calls.length,2)
})

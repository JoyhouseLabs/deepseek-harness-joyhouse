// Explicit qualification against the sibling Python service. --live makes one synthetic paid call.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { resolve } from 'node:path'
import { hostConnection } from './fixtures/host-connection.mjs'
import { createApi } from '../packages/joyhouse-dsh-mingli/src/client/api.ts'
import { birthFromForm, EMPTY_BIRTH } from '../packages/joyhouse-dsh-mingli/src/client/birth-form.ts'
const live=process.argv.includes('--live'),serviceDir=resolve(import.meta.dirname,'../../joyhouse-mingli-service')
const sock=createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r))
const token=randomBytes(32).toString('hex'),env={...process.env,MINGLI_SERVICE_TOKEN:token,MINGLI_PORT:String(port)}
for(const key of Object.keys(env))if(key.startsWith('MINGLI_DEEPSEEK_'))delete env[key]
if(live){const configured=parseEnv(readFileSync(resolve(serviceDir,'.env'),'utf8'));for(const [key,value]of Object.entries(configured))if(key.startsWith('MINGLI_DEEPSEEK_'))env[key]=value;assert.ok(env.MINGLI_DEEPSEEK_API_KEY,'live qualification requires dedicated configured key')}
const server=spawn(resolve(serviceDir,'.venv/bin/python'),['-m','joyhouse_mingli.cli'],{cwd:serviceDir,env,stdio:['ignore','ignore','ignore']})
let spawnFailed=false;server.on('error',()=>{spawnFailed=true})
const cleanups=[]
try{
  const base=`http://127.0.0.1:${port}`;let ready=false
  for(let i=0;i<100;i++){if(spawnFailed||server.exitCode!==null)throw Error('Python service startup failed');try{ready=(await fetch(base+'/healthz',{signal:AbortSignal.timeout(500)})).ok;if(ready)break}catch{}await new Promise(r=>setTimeout(r,100))}
  assert.ok(ready,'service readiness')
  process.env.MINGLI_SERVICE_URL=base;process.env.MINGLI_SERVICE_TOKEN=token
  const host=await hostConnection({after:fn=>cleanups.push(fn)}),require=createRequire(new URL('../packages/joyhouse-dsh-mingli/package.json',import.meta.url))
  const {ToolsService}=await import(require.resolve('@deepseek-ai/dsh-tools'))
  host.ctx.provide('systemPrompt',{tools:()=>()=>{}});host.ctx.provide('approval',{request:async()=> 'rejected'})
  await host.mount({apply(ctx){new ToolsService(ctx)}})
  await host.mount(await import('../packages/joyhouse-dsh-mingli/lib/index.js'))
  const api=createApi(await host.client()),status=await api('status');assert.equal(status.configured,true);assert.equal(status.interpretation_available,live)
  for(const kind of ['bazi','ziwei']){
    const chart={kind,birth_time:'1996-04-18T14:06:00+08:00',late_zi:'next_day',...kind==='ziwei'?{gender:0}:{}}
    const result=await api(kind+'_chart',{chart})
    if(kind==='bazi')assert.equal(result.chart.bazi,'丙子 壬辰 乙酉 癸未');else assert.equal(result.chart.palaces.length,12)
    const analysis=await api('mingli_analysis',{chart});assert.ok(analysis.evidence.length>0);assert.equal(analysis.chart_sha256.length,64)
    const birth={calendar:'solar',year:2024,month:2,day:10,hour:12,minute:30,second:0,leap_month:false,timezone:'Asia/Shanghai'}
    const civil={kind,late_zi:'next_day',...kind==='ziwei'?{gender:0}:{}}
    const solar=await api(kind+'_chart',{chart:{...civil,birth_input:birth}})
    const lunarInput=birthFromForm({...EMPTY_BIRTH,calendar:'lunar',year:'2024',month:'1',day:'1',hour:'12',minute:'30'})
    const lunar=await api(kind+'_chart',{chart:{...civil,birth_input:lunarInput}})
    assert.deepEqual(solar.chart,lunar.chart)
    assert.equal(solar.birth_resolution.birth_time,lunar.birth_resolution.birth_time)
    assert.equal(lunar.birth_resolution.input.calendar,'lunar')
  }
  const started=Date.now()
  const reading=await api('mingli_interpretation',{chart:{kind:'bazi',birth_time:'1996-04-18T14:06:00+08:00',late_zi:'next_day'},consent:true,question:'请简要解释主要结构及限制，分为两项。'})
  assert.equal(reading.status,live?'completed':'unavailable',reading.error?.code)
  if(!live){
    const followup=await api('mingli_interpretation',{chart:{kind:'bazi',birth_time:'1996-04-18T14:06:00+08:00',late_zi:'next_day'},consent:true,question:'刚才的依据是什么？',history:[{question:'合成问题',answer:'合成回答摘要'}]})
    assert.equal(followup.status,'unavailable');assert.equal(followup.analysis.chart_sha256,reading.analysis.chart_sha256)
  }
  console.log(JSON.stringify({status:'passed',transport:'official Connection → packaged Host → real Python HTTP',charts:['bazi','ziwei'],analysis:true,realModel:live,interpretation:reading.status,elapsedSeconds:(Date.now()-started)/1000,model:reading.model_run?.returned_model,usage:reading.model_run?.usage},null,2))
}finally{
  for(const fn of cleanups.reverse())await fn()
  if(server.exitCode===null&&server.signalCode===null){const closed=once(server,'close');server.kill('SIGTERM');const timer=setTimeout(()=>server.kill('SIGKILL'),5000);await closed;clearTimeout(timer)}
}

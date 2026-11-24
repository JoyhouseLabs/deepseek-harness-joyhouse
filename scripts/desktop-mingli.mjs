// Explicit local development launcher. Only the service token reaches the desktop Host.
import { parseEnv } from 'node:util'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
const root=resolve(import.meta.dirname,'..'),serviceDir=resolve(root,'../joyhouse-mingli-service')
const config=parseEnv(readFileSync(resolve(serviceDir,'.env'),'utf8'))
const token=config.MINGLI_SERVICE_TOKEN,port=Number(config.MINGLI_PORT??8316)
if(!token||!/^[\x21-\x7e]{32,}$/.test(token)||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid Mingli service token or port in local configuration')
const base=`http://127.0.0.1:${port}`
let service,desktop
async function ready(){try{const r=await fetch(base+'/v1/meta',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(700)});return r.ok}catch{return false}}
async function stop(child){if(child&&child.exitCode===null&&child.signalCode===null){const closed=once(child,'close');child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),5000);await closed;clearTimeout(timer)}}
const onSignal=()=>{void stop(desktop);void stop(service)}
process.on('SIGINT',onSignal);process.on('SIGTERM',onSignal)
try{
  if(!await ready()){
    service=spawn('uv',['run','--env-file','.env','--frozen','joyhouse-mingli'],{cwd:serviceDir,stdio:'inherit',env:process.env})
    service.on('error',()=>{process.exitCode=1})
    for(let i=0;i<100&&!await ready();i++){if(service.exitCode!==null)throw Error('Mingli service failed to start');await new Promise(r=>setTimeout(r,100))}
    if(!await ready())throw Error('Mingli service did not become ready')
  }
  const meta=await(await fetch(base+'/v1/meta',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(2000)})).json()
  if(!meta.capabilities?.includes('birth.resolve'))throw Error('Restart the updated Mingli service (0.4.0 or newer) before launching the calendar-enabled plugin')
  const env={...process.env,MINGLI_SERVICE_URL:base,MINGLI_SERVICE_TOKEN:token}
  for(const key of Object.keys(env))if(key.startsWith('MINGLI_DEEPSEEK_'))delete env[key]
  desktop=spawn(process.execPath,[resolve(root,'scripts/desktop-dev.mjs')],{cwd:root,env,stdio:'inherit'})
  const [code]=await once(desktop,'close');process.exitCode=code??1
}finally{await stop(desktop);await stop(service)}

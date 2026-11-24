import {randomBytes,randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createServer,request} from 'node:http'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const [qa,cloud]=process.argv.slice(2)
assert.ok(qa.startsWith('/private/tmp/jh-personal-qa.'))
const {createApp}=await import(pathToFileURL(join(cloud,'apps/api/app.ts')).href)
const root=join(cloud,'dist')
const origin='http://127.0.0.1:43211'
const app=await createApp({origin,databaseUrl:'postgresql://synthetic@127.0.0.1:'+readFileSync(join(qa,'pgport'),'utf8')+'/preview_personal',
 csrfKey:randomBytes(32).toString('base64url'),personalDevicesEnabled:true,staticRoot:join(root,'public'),release:JSON.parse(readFileSync(join(root,'release.json'),'utf8')),
 artifact:join(root,'artifacts/joyhouse-dsh-knowledge-0.5.0.tgz')})
await new Promise(r=>app.server.listen(0,'127.0.0.1',r))
const addr='http://127.0.0.1:'+app.server.address().port
const session=await app.auth.issue('https://local.invalid','synthetic-'+randomUUID(),'Synthetic')
const cookie='joyhouse_cloud_session='+session.token
const {csrf}=await(await fetch(addr+'/api/session',{headers:{cookie}})).json()
async function web(path,body?,method?){const r=await fetch(addr+path,{method:method??(body?'POST':'GET'),headers:{'Content-Type':'application/json',cookie,Origin:origin,'x-csrf-token':csrf},...(body?{body:JSON.stringify(body)}:{})});const value=await r.json();if(!r.ok)throw Error(path+' '+JSON.stringify(value));return value}
async function device(){const res=await fetch(addr+'/api/desktop/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({product:'life'})});const c=await res.json();assert(c.id);await web('/api/desktop/approve',{id:c.id,code:c.code});return c}
const one=await device(),two=await device()
const {receipt:{cardId}}=await web('/api/life-check/practices',{generation:0,operationId:randomUUID(),confirmed:true,title:'QA practice',event:'private background sentinel',lastAction:'答应',situation:'收到要约',intent:'核实时间'})
async function authorize(deviceId){
 const current=await web('/api/personal-context/practice/'+cardId)
 const selected=current.fragments.find(s=>s.kind==='rule')
 return web('/api/personal-devices/grants',{operationId:randomUUID(),deviceId,kind:'practice',objectId:cardId,practiceId:cardId,sources:[{id:selected.id,digest:selected.digest}],title:current.title,expiresAt:new Date(Date.now()+3600000).toISOString(),confirmed:true})
}
const {grant}=await authorize(one.id)
const job=await web('/api/personal-devices/grants/'+grant.id+'/jobs',{operationId:randomUUID(),confirmed:true})
const scopeTwo=await(await fetch(addr+'/api/desktop/personal/grants',{headers:{authorization:'Bearer '+two.token}})).json()
assert.deepEqual(scopeTwo.grants,[])
const claim=await(await fetch(addr+'/api/desktop/personal/jobs/claim',{method:'POST',headers:{authorization:'Bearer '+two.token,'content-type':'application/json'},body:JSON.stringify({operationId:randomUUID()})})).json()
assert.equal(claim.job,null)
let offline=false
const proxy=createServer((req,res)=>{
 if(offline){req.socket.destroy();return}
 const up=request(addr+req.url,{method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});up.on('error',()=>res.destroy());req.pipe(up)
})
await new Promise(r=>proxy.listen(0,'127.0.0.1',r))
const secret=randomBytes(20).toString('hex')
const ctl=createServer(async(req,res)=>{try{
 if(req.headers.authorization!=='Bearer '+secret){res.writeHead(403).end();return}
 if(req.url==='/offline')offline=true
 if(req.url==='/online')offline=false
 if(req.url==='/verify'){
  const info=await web('/api/personal-devices/grants'), saved=info.grants[0].jobs.find(j=>j.id===job.id)
  assert.equal(saved.status,'ready');assert.equal(saved.text,'A local preparation candidate.')
  const accepted=await web('/api/personal-devices/jobs/'+job.id+'/accept',{operationId:randomUUID(),confirmed:true,text:saved.text})
  assert(accepted.receipt.recordId)
  const card=(await web('/api/life-check/practices/'+cardId)).practice
  assert.equal(card.counts.preparations,2);assert.equal(card.counts.encounters,0)
 }
 if(req.url==='/revoke'){await web('/api/personal-devices/grants/'+grant.id,undefined,'DELETE')}
 if(req.url==='/handoff'){
  const first=await(await fetch(addr+'/api/desktop/personal/grants',{headers:{authorization:'Bearer '+one.token}})).json()
  assert.deepEqual(first.grants,[])
  await authorize(two.id)
 }
 if(req.url==='/change-sources'){
  for(const action of ['pause','resume']){
   const {practice}=await web('/api/life-check/practices/'+cardId)
   await web('/api/life-check/practices/'+cardId,{generation:0,operationId:randomUUID(),action,revision:practice.revision})
  }
 }
 if(req.url==='/grant-again')await authorize(two.id)
 if(req.url==='/verify-second'){
  const card=(await web('/api/life-check/practices/'+cardId)).practice
  assert.equal(card.counts.preparations,3);assert.equal(card.counts.encounters,0)
 }
 if(req.url==='/stop'){res.end('ok');ctl.close();proxy.close();await app.close();return}
 res.end('ok')
 }catch(e){res.writeHead(500).end(String(e))}})
await new Promise(r=>ctl.listen(0,'127.0.0.1',r))
writeFileSync(join(qa,'credential.json'),JSON.stringify({id:one.id,code:one.code,token:one.token}),{mode:0o600})
writeFileSync(join(qa,'credential-second.json'),JSON.stringify({id:two.id,code:two.code,token:two.token}),{mode:0o600})
writeFileSync(join(qa,'fixture.json'),JSON.stringify({origin:'http://127.0.0.1:'+proxy.address().port,ctl:'http://127.0.0.1:'+ctl.address().port,secret}),{mode:0o600})
console.log('Two synthetic device identities confirmed; scoped grant and work queued. API and isolated control ready.')

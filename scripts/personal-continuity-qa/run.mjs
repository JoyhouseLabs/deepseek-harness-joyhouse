// Opens a disposable macOS WKWebView and runs the production UI / native bridge
// against an isolated copy of the Cloud API. No production data or device paths.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const here=dirname(fileURLToPath(import.meta.url)), root=resolve(here,'../..')
const cloud=resolve(process.argv[2] ?? '')
const pg=process.env.PGBIN??'/opt/homebrew/opt/postgresql@16/bin'
assert.equal(process.platform,'darwin')
assert.ok(process.argv[2] && existsSync(join(cloud,'dist/release.json')), 'Supply the path to a built personal Cloud checkout.')
const qa=mkdtempSync('/private/tmp/jh-personal-qa.')
const desktop=join(root,'apps/desktop'), crate=join(desktop,'src-tauri')
const id='chat.joyhouse.qa.personal.'+randomBytes(6).toString('hex')
const example='personal_continuity_wk_acceptance', examplePath=join(crate,'examples',example+'.rs')
const env={...process.env,JH_VALIDATION_DIR:qa}
let cloudProcess, pgStarted=false, generated=false
const servers=[]
function start(command,args) {
  return spawn(command,args,{cwd:root,env,stdio:['ignore','inherit','inherit']})
}
async function run(command,args,timeout=60000) {
  const proc=start(command,args)
  const timer=setTimeout(()=>proc.kill('SIGKILL'),timeout)
  try { const [code]=await once(proc,'close');assert.equal(code,0,command+' failed') }
  finally {clearTimeout(timer)}
}
async function listen(server){
  servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening')
  return server.address().port
}
async function uiServer(script,frameOrigin) {
  const html='<!doctype html><html lang="en" data-frame="'+(frameOrigin??'')+'"><meta charset="utf-8"><main id="root"></main><script src="/app.js"></script></html>'
  const server=createServer((req,res)=>{
    const js=req.url==='/app.js'
    res.writeHead(200,{'content-type':js?'text/javascript':'text/html; charset=utf-8'})
    res.end(js?script:html)
  })
  return listen(server)
}
async function bundle(file,resolveDir) {
  const {build}=createRequire(realpathSync(join(desktop,'node_modules/vite/package.json')))('esbuild')
  const result=await build({stdin:{contents:readFileSync(join(here,file),'utf8'),sourcefile:file,loader:'tsx',resolveDir},
    bundle:true,write:false,jsx:'automatic',alias:{'@':join(desktop,'src')},define:{'process.env.NODE_ENV':'"production"'}})
  return result.outputFiles[0].contents
}
try {
  const reserve=createServer()
  const pgPort=await listen(reserve);await new Promise(r=>reserve.close(r))
  writeFileSync(join(qa,'pgport'),String(pgPort))
  await run(join(pg,'initdb'),['-D',join(qa,'pg'),'-U','synthetic','--no-locale','--encoding=UTF8','--auth=trust'])
  await run(join(pg,'pg_ctl'),['-D',join(qa,'pg'),'-l',join(qa,'pg.log'),'-o','-h 127.0.0.1 -k '+qa+' -p '+pgPort,'-w','start'])
  pgStarted=true
  await run(join(pg,'createdb'),['-h',qa,'-p',String(pgPort),'-U','synthetic','preview_personal'])
  cloudProcess=start(process.execPath,['--experimental-transform-types',join(here,'cloud.mts'),qa,cloud])
  for(let i=0;i<300 && !existsSync(join(qa,'fixture.json')) && cloudProcess.exitCode===null;i++) await delay(100)
  const fixture=JSON.parse(readFileSync(join(qa,'fixture.json'),'utf8'))
  assert.match(fixture.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const frame=await uiServer(await bundle('frame.ts',join(root,'packages/joyhouse-dsh-workbench')))
  const ui=await uiServer(await bundle('client.tsx',desktop),'http://127.0.0.1:'+frame)
  writeFileSync(join(qa,'uiport'),String(ui))
  const native=join(crate,'src/service/account.rs'), origin='const ORIGIN: &str = "https://app.joyhouse.chat";'
  const src=readFileSync(native,'utf8')
  assert.ok(src.includes(origin),'native production origin changed')
  mkdirSync(join(qa,'account'))
  writeFileSync(join(qa,'account/mod.rs'),src.replace(origin,'const ORIGIN: &str = "'+fixture.origin+'";'))
  writeFileSync(join(qa,'account/personal.rs'),readFileSync(join(crate,'src/service/account/personal.rs')))
  mkdirSync(join(crate,'examples'),{recursive:true})
  writeFileSync(examplePath,readFileSync(join(here,'window.rs.in'),'utf8').replaceAll('__APP_ID__',id).replace('__ACCOUNT__',join(qa,'account/mod.rs')),{flag:'wx'})
  generated=true
  await run('cargo',['build','--manifest-path',join(crate,'Cargo.toml'),'--example',example],600000)
  for(const device of ['first','second']){
    env.JH_QA_DEVICE=device
    await run(join(crate,'target/debug/examples',example),[],120000)
    const result=JSON.parse(readFileSync(join(qa,'window-result-'+device+'.json'),'utf8'))
    assert.equal(result.passed,true)
    console.log(JSON.stringify({device,...result}))
  }
} finally {
  if(cloudProcess?.exitCode===null)cloudProcess.kill('SIGTERM')
  for(const s of servers)if(s.listening){s.closeAllConnections();await new Promise(r=>s.close(r))}
  if(pgStarted)await run(join(pg,'pg_ctl'),['-D',join(qa,'pg'),'-w','-m','fast','stop'])
  if(generated)rmSync(examplePath)
  for(const device of ['first','second']){
    const marker=join(qa,'qa-data-path-'+device)
    if(existsSync(marker)){
      const path=readFileSync(marker,'utf8')
      assert.equal(path,join(process.env.HOME,'Library/Application Support',id+'.'+device));rmSync(path,{recursive:true})
    }
  }
  rmSync(qa,{recursive:true})
}

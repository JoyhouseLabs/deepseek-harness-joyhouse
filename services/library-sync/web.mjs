import { readFileSync } from 'node:fs'
import { timingSafeEqual } from 'node:crypto'
import { HttpError } from './store.mjs'
import { WebStore, SESSION_AGE } from './web-store.mjs'

const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/web/app.mjs', ['app.mjs','text/javascript; charset=utf-8']],
  ['/web/preview.mjs', ['preview.mjs','text/javascript; charset=utf-8']],
  ['/web/styles.css', ['styles.css','text/css; charset=utf-8']],
].map(([route,[file,type]]) => [route,{ type, bytes:readFileSync(new URL(`../../packages/joyhouse-library-web/src/${file}`,import.meta.url)) }]))
const mime = { png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif' }
export const webHeaders = {
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer', 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415,'WEB_JSON_REQUIRED')
  const chunks=[];let size=0
  for await (const chunk of req) {
    size+=chunk.length
    if (size>16384) throw new HttpError(413,'WEB_BODY_TOO_LARGE')
    chunks.push(chunk)
  }
  try { const value=JSON.parse(Buffer.concat(chunks).toString()); if (!value || Array.isArray(value) || typeof value!=='object') throw new Error(); return value }
  catch { throw new HttpError(400,'WEB_INVALID_JSON') }
}
export function createWebHandler(store, { publicUrl = process.env.JOYHOUSE_SYNC_PUBLIC_URL ?? 'http://127.0.0.1:4410' } = {}) {
  const origin = new URL(publicUrl).origin
  const secure = new URL(publicUrl).protocol === 'https:'
  if (!secure && !['localhost','127.0.0.1','[::1]'].includes(new URL(publicUrl).hostname)) throw new Error('HTTPS_REQUIRED')
  const cookieName = secure ? '__Host-joyhouse_library' : 'joyhouse_library'
  const web = new WebStore(store), logins = new Map()
  function cookie(token, age=SESSION_AGE/1000) { return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}` }
  return async function handle(req,res,url) {
    const asset=assets.get(url.pathname)
    if (!asset && !url.pathname.startsWith('/web/')) return false
    function send(status,data,headers={}) { res.writeHead(status,{...webHeaders,'Content-Type':'application/json; charset=utf-8',...headers});res.end(JSON.stringify(data)) }
    try {
      if (asset && ['GET','HEAD'].includes(req.method)) {
        res.writeHead(200,{...webHeaders,'Content-Type':asset.type});res.end(req.method==='HEAD'?undefined:asset.bytes);return true
      }
      if (req.headers['sec-fetch-site']==='cross-site') throw new HttpError(403,'WEB_ORIGIN_REJECTED')
      if (req.method==='POST' && req.headers.origin!==origin) throw new HttpError(403,'WEB_ORIGIN_REJECTED')
      if (url.pathname==='/web/api/login' && req.method==='POST') {
        // Failed login limits are per client IP; only trust Nginx's overwritten IP on loopback.
        const peer=req.socket.remoteAddress
        const ip=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer) ? req.headers['x-real-ip'] || peer : peer
        const now=Date.now()
        for (const [key,rate] of logins) if (now-rate.start>600000) logins.delete(key)
        if (logins.size>=10000 && !logins.has(ip)) throw new HttpError(429,'WEB_RATE_LIMITED')
        const rate=logins.get(ip) ?? {start:now,count:0};logins.set(ip,rate)
        if (++rate.count>20) throw new HttpError(429,'WEB_RATE_LIMITED')
        const data=await body(req)
        if (data.endpoint!==undefined) {
          try { if (new URL(data.endpoint).origin!==origin) throw new Error() }
          catch { throw new HttpError(400,'WEB_WRONG_SERVER') }
        }
        const login=web.login(data.vault,data.token)
        logins.delete(ip)
        send(200,{account:login.account,vault:login.vault,csrf:login.csrf,expires:login.expires},{'Set-Cookie':cookie(login.session)})
        return true
      }
      const token = (req.headers.cookie ?? '').split(';').map(s=>s.trim()).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1)
      const auth=web.authorize(token)
      if (req.method==='POST') {
        const csrf=req.headers['x-csrf-token']
        if (typeof csrf!=='string' || !/^[a-f0-9]{64}$/.test(csrf) || !timingSafeEqual(Buffer.from(csrf),Buffer.from(auth.csrf))) throw new HttpError(403,'WEB_CSRF_REJECTED')
      }
      if (req.method==='GET' && url.pathname==='/web/api/session') send(200,{account:auth.account,vault:auth.vault,csrf:auth.csrf,expires:auth.expires})
      else if (req.method==='POST' && url.pathname==='/web/api/logout') { web.logout(token);send(200,{ok:true},{'Set-Cookie':cookie('',0)}) }
      else if (req.method==='GET' && url.pathname==='/web/api/manifest') send(200,store.manifest(auth.vault))
      else if (req.method==='GET' && url.pathname==='/web/api/entries') send(200,web.list(auth.vault,{q:url.searchParams.get('q')??'',kind:url.searchParams.get('kind')??'all',offset:Number(url.searchParams.get('offset')??0)}))
      else if (req.method==='GET' && url.pathname==='/web/api/note') {
        const path=url.searchParams.get('path')
        if (typeof path!=='string' || !/\.md$/i.test(path)) throw new HttpError(400,'WEB_NOT_A_NOTE')
        const file=web.file(auth.vault,path,url.searchParams.get('rev'))
        send(200,{path:file.path,rev:file.rev,time:file.time,content:Buffer.from(file.dataBase64,'base64').toString('utf8')})
      }
      else if (req.method==='GET' && url.pathname==='/web/api/image') {
        const path=url.searchParams.get('path'), type=mime[path?.split('.').at(-1)?.toLowerCase()]
        if (!type) throw new HttpError(400,'WEB_NOT_AN_IMAGE')
        const file=web.file(auth.vault,path,url.searchParams.get('rev'))
        res.writeHead(200,{...webHeaders,'Content-Type':type});res.end(Buffer.from(file.dataBase64,'base64'))
      }
      else if (req.method==='GET' && url.pathname==='/web/api/history') send(200,store.history(auth.vault,url.searchParams.get('path'),Number(url.searchParams.get('before')??Number.MAX_SAFE_INTEGER)))
      else if (req.method==='POST' && url.pathname==='/web/api/restore') { const data=await body(req);send(200,web.restore(auth,data.path,data.rev)) }
      else throw new HttpError(404,'WEB_NOT_FOUND')
    } catch (error) { send(error instanceof HttpError?error.status:500,{error:error instanceof HttpError?error.message:'WEB_REQUEST_FAILED'}) }
    return true
  }
}

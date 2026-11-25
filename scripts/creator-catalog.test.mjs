import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {BUILTIN_CATALOG,ModelCatalog,acceptsFirstFrame,catalogDescriptor,catalogModel,catalogView,familyFor,knownModel,resolveModel} from '../packages/joyhouse-dsh-creator/src/catalog.ts'
import {adapterFor} from '../packages/joyhouse-dsh-creator/src/adapters.ts'
import {BudgetLedger,GenerationQueue} from '../packages/joyhouse-dsh-creator/src/queue.ts'
import {referenceDataUrl} from '../packages/joyhouse-dsh-creator/src/media-reference.ts'
import {MEDIA_CAPABILITIES,generationSpec,mediaPrice} from '../packages/joyhouse-dsh-creator/src/media-options.ts'
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts'
import {ProductionService} from '../packages/joyhouse-dsh-creator/src/media.ts'
import {contentKey} from '../packages/joyhouse-dsh-creator/src/media-types.ts'
import {card,command} from '../packages/joyhouse-dsh-creator/src/render.ts'

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'creator-catalog-')),store=new CreatorStore(':memory:');const keys=new Map()
 const service=new ProductionService(store,root,{read:async id=>keys.get(id),write:async(v,id)=>{keys.set(id,v)}})
 t.after(async()=>{service.dispose();await service.idle();store.close();await rm(root,{recursive:true,force:true})})
 const mutate=(method,d)=>store.mutate(method,{...d,version:store.read().version,operationId:randomUUID()})
 const identityId=mutate('identity.save',{profile:{name:'Demo',platform:'视频号',positioning:'科技',audience:'普通读者',tone:'专业',boundaries:'准确',style:''}}).id
 const topicId=mutate('topic.add',{identityId,title:'测试产品',brief:'Facts'}).id
 const projectId=mutate('project.create',{identityId,topicId,format:'video-script',referenceIds:[]}).id
 const p=()=>store.read().projects.find(p=>p.id===projectId)
 mutate('project.plan',{identityId,id:projectId,basePlan:null,research:'Checked',outline:'Facts'})
 mutate('project.save',{identityId,id:projectId,baseRevision:null,content:'这是用于验证的中文内容。'})
 mutate('project.storyboard',{identityId,id:projectId,basePlan:p().plans.at(-1).id,baseRevision:p().revisions.at(-1).id,baseStoryboard:null,baseLayout:null,storyboard:{aspectRatio:'16:9',fps:24,style:'animation',continuity:'蓝色图形',musicDirection:'Soft',shots:[{id:'s1',title:'事实',durationSeconds:1,narration:'这是事实。',subtitle:'事实',visual:'图解',prompt:'Simple diagram',sourceIds:[]}]}})
 const call=(method,d={})=>service.call(method,{identityId,projectId,key:contentKey(p()),...d})
 const start=async(kind,other={})=>{const job=await call('media.start',{kind,operationId:randomUUID(),...other});await service.idle();return service.state(projectId).jobs.find(j=>j.id===job.id)}
 return{root,store,service,call,start,projectId}
}
async function listen(t,handler){const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));return server}
const frameCapable={id:'kling-video-v3',kind:'video',status:'experimental',family:'openai-video',inputs:{image:'base64',firstFrame:true},outputs:{ratios:['16:9'],resolutions:['720p'],seconds:{min:4,max:15,step:1}}}
const gateway=(catalog,posts,video)=>(req,res)=>{res.setHeader('content-type','application/json');const url=new URL(req.url,'http://gateway.local')
 if(url.pathname==='/v1/models')return res.end(JSON.stringify({object:'list',data:[{id:'gpt-image-2'},{id:'kling-video-v3'}]}))
 if(url.pathname==='/v1/creator/models')return res.end(JSON.stringify(catalog))
 if(req.method==='POST'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{posts.push(JSON.parse(body));res.end(JSON.stringify({id:'vid-1',status:'completed'}))});return}
 if(url.pathname==='/v1/videos/vid-1/content'){res.setHeader('content-type','video/mp4');return res.end(video)}
 res.statusCode=404;res.end('{}')}

test('catalog descriptors drop unusable entries and keep the legacy capability list in step',()=>{
 const ok=catalogDescriptor(frameCapable);assert.equal(ok.family,'openai-video');assert.equal(ok.inputs.firstFrame,true);assert.equal(ok.outputs.seconds.min,4)
 assert.equal(catalogDescriptor({...frameCapable,family:undefined}).family,undefined)
 for(const bad of [{...frameCapable,id:''},{...frameCapable,id:'has space'},{...frameCapable,kind:'3d'},{...frameCapable,status:'guaranteed'},{...frameCapable,inputs:{firstFrame:true}},{...frameCapable,inputs:{image:'upload'}},{...frameCapable,inputs:{image:'both',maxReferences:20}},
  {...frameCapable,outputs:{ratios:['4:3'],resolutions:[]}},
  {...frameCapable,outputs:{ratios:['16:9'],resolutions:['720p'],seconds:{min:10,max:5,step:1}}},{...frameCapable,family:'kling-native'},{...frameCapable,family:'aiai-image'},
  {...frameCapable,outputs:{ratios:['16:9'],resolutions:['720p','720p']}},{...frameCapable,outputs:{ratios:['16:9'],resolutions:[' ']}}])assert.equal(catalogDescriptor(bad),null,JSON.stringify(bad))
 for(const model of BUILTIN_CATALOG.models)assert.deepEqual(catalogDescriptor(model),model)
 assert.deepEqual(MEDIA_CAPABILITIES.map(c=>[c.id,c.kind]),[['gpt-image-2','image'],['kling-video-v3','video']]);assert.deepEqual([MEDIA_CAPABILITIES[1].minSeconds,MEDIA_CAPABILITIES[1].maxSeconds],[4,15])
})

test('a price is accepted only in the shape the gateway computes',()=>{
 const quote={currency:'CNY',unit:'second',source:'gateway',sizes:[{size:'720x1280',price:.6}]}
 assert.deepEqual(catalogModel({...frameCapable,price:quote}).price,quote)
 // A price that does not add up would be shown to the user, so the whole entry is refused.
 for(const price of [{...quote,currency:'USD'},{...quote,unit:'image'},{...quote,source:'operator'},{...quote,sizes:[]},
  {...quote,sizes:[{size:'720p',price:.6}]},{...quote,sizes:[{size:'720x1280',price:-1}]},{...quote,sizes:[{size:'720x1280',price:.6},{size:'720x1280',price:.7}]}])
  assert.equal(catalogModel({...frameCapable,price}),null,JSON.stringify(price))
 // Speech and music models are neither per image nor per second, so they carry no price.
 const voice={id:'voice',kind:'tts',status:'experimental',outputs:{ratios:['1:1'],resolutions:[],voices:['stella']}}
 assert.equal(catalogModel(voice).price,undefined);assert.equal(catalogModel({...voice,price:quote}),null)
})

test('a catalog exactly as the gateway publishes it is accepted, prices included',()=>{
 // Verbatim response of the gateway's GET /v1/creator/models for its test catalog and test billing rules
 // (joyhouse-gateway, controller/creator_catalog_test.go), dumped from the handler.
 const published=JSON.parse(`{"models":[{"id":"gpt-image-2","kind":"image","status":"experimental","outputs":{"ratios":["1:1","9:16","16:9"],"resolutions":["1024x1024","1024x1792","1792x1024"]},"price":{"currency":"CNY","unit":"image","source":"gateway","sizes":[{"size":"1024x1024","price":0.053},{"size":"1024x1792","price":0.108},{"size":"1792x1024","price":0.053}]}},{"id":"kling-video-v3","kind":"video","status":"experimental","outputs":{"ratios":["1:1","9:16","16:9"],"resolutions":["720x720","720x1280","1280x720","1080x1920","1920x1080"],"seconds":{"min":4,"max":15,"step":1}},"price":{"currency":"CNY","unit":"second","source":"gateway","sizes":[{"size":"720x720","price":0.6},{"size":"720x1280","price":0.6},{"size":"1280x720","price":0.6},{"size":"1080x1920","price":0.8},{"size":"1920x1080","price":0.8}]}},{"id":"vendor-video","kind":"video","status":"verified","family":"openai-video","inputs":{"image":"both","firstFrame":true,"maxReferences":4},"outputs":{"ratios":["9:16"],"resolutions":["720x1280"],"seconds":{"min":5,"max":10,"step":1}}},{"id":"voice","kind":"tts","status":"experimental","outputs":{"ratios":["1:1"],"resolutions":[],"voices":["stella","tide"]}}],"pricingVersion":"361a8ed311a786ec","schema":2,"version":"7ca2243bbabc71f3"}`)
 assert.equal(published.schema,2)
 const models=published.models.map(catalogModel)
 assert.deepEqual(models.map(model=>model===null),[false,false,false,false])
 assert.deepEqual(models.map(model=>model.price?.unit),['image','second',undefined,undefined])
 // The studio asks for 1024x1024, 1024x1792 and 1792x1024 images and for 720p video, so those are the prices it shows.
 assert.deepEqual(mediaPrice(models[0]),{id:'gpt-image-2',kind:'image',currency:'CNY',unit:'image',rates:{'1:1':.053,'9:16':.108,'16:9':.053}})
 assert.deepEqual(mediaPrice(models[1]),{id:'kling-video-v3',kind:'video',currency:'CNY',unit:'second',rates:{'1:1':.6,'9:16':.6,'16:9':.6}})
 assert.equal(mediaPrice(models[2]),null)
 // A price for another size of the same shape is not the price of the studio's request.
 const only1080=catalogModel({...models[1],price:{currency:'CNY',unit:'second',source:'gateway',sizes:[{size:'1080x1920',price:.8}]}})
 assert.equal(mediaPrice(only1080),null)
 const snapshot={...published,source:'gateway',fetchedAt:null,models}
 assert.equal(acceptsFirstFrame(resolveModel(snapshot,'aiai-v1','video','vendor-video')),true)
 assert.deepEqual(models[3].outputs.voices,['stella','tide'])
})

test('models resolve from the catalog and fall back to the connection protocol for family and limits',()=>{
 assert.deepEqual([familyFor('openai-media-v1','image'),familyFor('openai-media-v1','video'),familyFor('aiai-v1','image'),familyFor('aiai-v1','video')],['openai-image','openai-video','aiai-image','aiai-video'])
 const builtin=resolveModel(BUILTIN_CATALOG,'openai-media-v1','video','kling-video-v3');assert.equal(builtin.family,'openai-video');assert.equal(builtin.source,'builtin');assert.equal(acceptsFirstFrame(builtin),false)
 const custom=resolveModel(BUILTIN_CATALOG,'aiai-v1','video','vendor-video');assert.equal(custom.source,'unknown');assert.equal(custom.family,'aiai-video');assert.equal(custom.outputs.seconds,undefined)
 const published={schema:2,version:'v',source:'gateway',fetchedAt:null,models:[frameCapable]}
 const known=resolveModel(published,'aiai-v1','video','kling-video-v3');assert.equal(known.family,'openai-video');assert.equal(known.source,'gateway');assert.equal(acceptsFirstFrame(known),true)
 assert.equal(knownModel(published,'video','kling-video-v3'),true);assert.equal(knownModel(published,'image','kling-video-v3'),false)
 // URL-only references cannot be sent yet: references leave the device as inline image data.
 assert.equal(acceptsFirstFrame(resolveModel({...published,models:[{...frameCapable,inputs:{image:'url',firstFrame:true}}]},'aiai-v1','video','kling-video-v3')),false)
 assert.deepEqual(catalogView(published,['kling-video-v3','gpt-image-2']).models.map(m=>[m.id,m.available]),[['kling-video-v3',true]])
 assert.deepEqual(catalogView(published,[]).models.map(m=>m.available),[false])
})

test('model catalog prefers the gateway, serves the stored copy offline and falls back to built-ins',async t=>{
 const store=new CreatorStore(':memory:');t.after(()=>store.close());store.db.exec('CREATE TABLE IF NOT EXISTS production_config (id INTEGER PRIMARY KEY,document TEXT NOT NULL)')
 const calls=[];let reply=()=>Response.json({schema:2,version:'gw-7',models:[{id:'vendor-video',kind:'video',status:'experimental',outputs:{ratios:['9:16'],resolutions:['720p']}},{id:'bad',kind:'video',status:'experimental',outputs:{ratios:['4:3'],resolutions:[]}}]})
 const transport=async(url,init)=>{calls.push([String(url),init]);return reply()}
 const catalog=new ModelCatalog(store.db,0);assert.equal(catalog.current().source,'builtin');assert.equal(catalog.stored(),null)
 const gateway=await catalog.refresh({baseUrl:'https://gateway.example',apiKey:'synthetic',transport});assert.equal(gateway.source,'gateway');assert.equal(gateway.version,'gw-7');assert.deepEqual(gateway.models.map(m=>m.id),['vendor-video'])
 assert.equal(calls[0][0],'https://gateway.example/v1/creator/models');assert.equal(calls[0][1].redirect,'error');assert.equal(calls[0][1].headers.authorization,'Bearer synthetic')
 assert.equal(catalog.stored().version,'gw-7')
 reply=()=>new Response(null,{status:404});const offline=await catalog.refresh({baseUrl:'https://gateway.example/v1',transport});assert.equal(offline.source,'cached');assert.equal(offline.models.length,1)
 // A restart on the same database still finds the copy, and a gateway that never published one uses the built-in list.
 assert.equal(new ModelCatalog(store.db).stored().version,'gw-7')
 reply=()=>{throw Error('offline')};assert.equal((await new ModelCatalog(store.db,0).refresh({baseUrl:'https://other.example/v1',transport})).source,'cached')
 reply=()=>Response.json({schema:2,version:'gw-8',models:[{id:'vendor-video',kind:'video',status:'experimental',outputs:{ratios:['9:16'],resolutions:['720p']}}]})
 calls.length=0;const throttled=new ModelCatalog(store.db,60_000);await throttled.refresh({baseUrl:'https://gateway.example/v1',transport});await throttled.refresh({baseUrl:'https://gateway.example/v1',transport});assert.equal(calls.length,1)
 for(const payload of [{schema:1,models:[]},{schema:2,models:'x'},{schema:2,models:[]},{schema:2,models:[{id:'vendor-video',kind:'video',status:'experimental'}]}]){reply=()=>Response.json(payload);assert.equal((await new ModelCatalog(store.db,0).refresh({baseUrl:'https://gateway.example/v1',transport})).source,'cached')}
})

test('family adapters speak the compatible protocols and carry a first frame only for video',async()=>{
 const requests=[];const fetch=async(url,init)=>{requests.push({url:String(url),init});return Response.json({id:'task-1',status:'queued'})}
 const base='https://gateway.example/v1',options={apiKey:'synthetic',baseUrl:base,fetch}
 await adapterFor('openai-video').start({kind:'video',model:'vendor-video',prompt:'Move',spec:generationSpec('video','9:16',5),firstFrame:'data:image/jpeg;base64,/9j/AA=='},options)
 assert.equal(requests[0].url,`${base}/videos`);assert.deepEqual(JSON.parse(requests[0].init.body),{model:'vendor-video',prompt:'Move',seconds:'5',size:'720x1280',input_reference:'data:image/jpeg;base64,/9j/AA=='});assert.equal(requests[0].init.redirect,'error')
 await adapterFor('openai-video').poll('task-1',{...options,model:'vendor-video'});assert.equal(requests[1].url,`${base}/videos/task-1`);assert.equal(requests[1].init.method,'GET')
 await adapterFor('aiai-video').start({kind:'video',model:'kling-video-v3',prompt:'Move',spec:{aspectRatio:'16:9',resolution:'720p',durationSeconds:5},firstFrame:'https://cdn.example/frame.png'},{...options,baseUrl:'https://aiai.example/api/v1'})
 const legacy=JSON.parse(requests[2].init.body);assert.equal(requests[2].url,'https://aiai.example/api/v1/videos/generations');assert.equal(legacy.image,'https://cdn.example/frame.png');assert.equal(legacy.quality,'std');assert.equal(legacy.async,true)
 await adapterFor('openai-image').start({kind:'image',model:'gpt-image-2',prompt:'Still',spec:generationSpec('image','16:9',0)},options);assert.equal(requests[3].url,`${base}/images/generations`);assert.equal(JSON.parse(requests[3].init.body).size,'1792x1024')
 await adapterFor('aiai-image').poll('task-1',{...options,baseUrl:'https://aiai.example/api/v1',model:'gpt-image-2'});assert.equal(requests[4].url,'https://aiai.example/api/v1/images/task-1')
 assert.throws(()=>adapterFor('openai-video').start({kind:'image',model:'gpt-image-2',prompt:'Still',spec:generationSpec('image','16:9',0)},options),e=>e.code==='GENERATION_PROVIDER_FAMILY_INVALID'&&e.submissionOutcome==='not-submitted')
 await assert.rejects(adapterFor('openai-video').start({kind:'video',model:'vendor-video',prompt:'Move',spec:generationSpec('video','16:9',5),firstFrame:'file:///etc/passwd'},options),e=>e.code==='GENERATION_PROVIDER_REFERENCE_INVALID'&&e.submissionOutcome==='not-submitted')
 await assert.rejects(adapterFor('openai-image').start({kind:'image',model:'gpt-image-2',prompt:'Still',spec:generationSpec('image','16:9',0),firstFrame:'data:image/jpeg;base64,/9j/AA=='},options),e=>e.code==='GENERATION_PROVIDER_REFERENCE_INVALID'&&e.submissionOutcome==='not-submitted')
 assert.equal(requests.length,5)
})

test('generation queue bounds concurrency in arrival order and cancels or disposes without stalling',async()=>{
 const queue=new GenerationQueue(2),log=[],release=new Map()
 const task=id=>({id,run:signal=>new Promise(resolve=>{log.push('start '+id);release.set(id,()=>{log.push('end '+id);resolve()});signal.addEventListener('abort',()=>{log.push('abort '+id);resolve()},{once:true})})})
 const done=[...Array(5)].map((_,i)=>queue.add(task('t'+i)))
 assert.deepEqual(log,['start t0','start t1']);assert.equal(queue.active,2);assert.equal(queue.size,5)
 assert.throws(()=>queue.add(task('t0')),/QUEUE_DUPLICATE/)
 assert.equal(queue.cancel('t3'),true);assert.equal(queue.size,4);await done[3]
 release.get('t0')();await new Promise(r=>setTimeout(r,0));assert.deepEqual(log.slice(-2),['end t0','start t2'])
 assert.equal(queue.cancel('t2'),true);assert.deepEqual(log.slice(-1),['abort t2']);await new Promise(r=>setTimeout(r,0));assert.deepEqual(log.slice(-1),['start t4'])
 let idle=false;queue.idle().then(()=>{idle=true});await new Promise(r=>setTimeout(r,0));assert.equal(idle,false)
 queue.dispose();assert.deepEqual(log.slice(-2),['abort t1','abort t4'])
 await Promise.all(done);assert.equal(queue.size,0);await queue.idle().then(()=>{idle=true});assert.equal(idle,true)
 assert.throws(()=>queue.add(task('t9')),/QUEUE_DISPOSED/)
 // A failing task records its own failure and never holds a slot.
 const failing=new GenerationQueue(1);await failing.add({id:'f',run:async()=>{throw Error('boom')}});assert.equal(failing.size,0)
})

test('budget ledger reserves against a cap and settles at the charged amount',()=>{
 const budget=new BudgetLedger(1);assert.equal(budget.reserve(0.2),true);assert.equal(budget.reserve(0.8),true);assert.equal(budget.reserve(0.1),false);assert.equal(budget.remaining,0)
 budget.settle(0.2,0.15);assert.deepEqual([budget.reserved,budget.spent,budget.remaining],[0.8,0.15,0.05])
 budget.settle(0.8,0);assert.equal(budget.reserve(0.85),true);assert.equal(budget.reserve(0.000001),false)
 assert.equal(new BudgetLedger(Infinity).reserve(1e9),true)
 assert.throws(()=>new BudgetLedger(-1),/BUDGET_CAP_INVALID/);assert.throws(()=>budget.settle(5,0),/BUDGET_AMOUNT_INVALID/);assert.throws(()=>budget.reserve(NaN),/BUDGET_AMOUNT_INVALID/)
})

test('inline references become a bounded JPEG copy without touching the stored asset',async t=>{
 const root=await mkdtemp(join(tmpdir(),'creator-reference-'));t.after(()=>rm(root,{recursive:true,force:true}))
 const png=await card('Long title '.repeat(40),'Body '.repeat(400),'documentary',2400,1400),file=join(root,'frame.png');await writeFile(file,png)
 const url=await referenceDataUrl(file);assert.match(url,/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
 const bytes=Buffer.from(url.split(',')[1],'base64'),copy=join(root,'copy.jpg');await writeFile(copy,bytes)
 const info=JSON.parse(await command('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',copy])).streams[0]
 assert.ok(info.width<=1536&&info.height<=1536,JSON.stringify(info));assert.ok(bytes.length<2*1024*1024)
 assert.deepEqual(await readFile(file),png)
 await assert.rejects(referenceDataUrl(file,AbortSignal.abort()))
})

test('production service reads the catalog and generates video from an adopted first frame',async t=>{
 const f=await fixture(t),posts=[]
 await command('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=blue:s=64x64:d=1','-pix_fmt','yuv420p','-y',join(f.root,'clip.mp4')]);const video=await readFile(join(f.root,'clip.mp4'))
 let reachable=true;const server=await listen(t,(req,res)=>{if(!reachable){req.resume();res.statusCode=503;return res.end('{}')}return gateway({schema:2,version:'gw-1',pricingVersion:'p-1',models:[{...frameCapable,price:{currency:'CNY',unit:'second',source:'gateway',sizes:[{size:'720x1280',price:.6},{size:'1080x1920',price:.8}]}},{id:'gpt-image-2',kind:'image',status:'verified',outputs:{ratios:['16:9'],resolutions:['1024x1024','1792x1024']},price:{currency:'CNY',unit:'image',source:'gateway',sizes:[{size:'1024x1024',price:.1},{size:'1792x1024',price:.2}]}}]},posts,video)(req,res)})
 await f.service.call('media.configure',{baseUrl:`http://127.0.0.1:${server.address().port}/v1`,imageModel:'gpt-image-2',videoModel:'kling-video-v3',apiKey:'test-secret'})
 const listed=await f.call('media.catalog');assert.equal(listed.catalog.source,'gateway');assert.equal(listed.catalog.pricingVersion,'p-1');assert.equal(listed.catalog.models.find(m=>m.id==='kling-video-v3').available,true)
 // Reference prices are the gateway's own at the exact sizes the studio requests; it never asks for 1080p.
 assert.deepEqual(listed.prices,[{id:'kling-video-v3',kind:'video',currency:'CNY',unit:'second',rates:{'9:16':.6}},{id:'gpt-image-2',kind:'image',currency:'CNY',unit:'image',rates:{'1:1':.1,'16:9':.2}}])
 const imported=await f.call('media.import',{slot:'s1',kind:'image',base64:(await card('Frame','Body','documentary',640,360)).toString('base64')}),image=f.service.state(f.projectId).assets.find(a=>a.id===imported.id)
 await f.call('media.bind',{assetId:image.id,slot:'s1',role:'visual',version:f.service.state(f.projectId).version})
 const start={kind:'video',slot:'s1',prompt:'Camera pushes in',consent:true,durationSeconds:5,firstFrameAssetId:image.id,operationId:randomUUID()}
 const job=await f.start('video',start);assert.equal(job.status,'completed',job.error)
 assert.equal(posts.length,1);assert.equal(posts[0].model,'kling-video-v3');assert.equal(posts[0].seconds,'5');assert.equal(posts[0].size,'1280x720');assert.match(posts[0].input_reference,/^data:image\/jpeg;base64,/);assert.equal(posts[0].image,undefined)
 const clip=f.service.state(f.projectId).assets.find(a=>a.id===job.assets[0]);assert.equal(clip.kind,'video');assert.equal(job.firstFrame,image.id)
 await assert.rejects(f.call('media.start',{...start,firstFrameAssetId:'another'}),/OPERATION_CONFLICT/)
 await assert.rejects(f.call('media.start',{...start,operationId:randomUUID(),firstFrameAssetId:'missing'}),/MEDIA_STALE/)
 await assert.rejects(f.call('media.start',{...start,operationId:randomUUID(),kind:'image'}),/INVALID_INPUT/)
 // An unreachable gateway no longer fails the background catalog read; the explicit connection test still reports it.
 reachable=false;const degraded=await f.call('media.catalog');assert.deepEqual(degraded.models,[]);assert.equal(degraded.catalog.models.length,2)
 await assert.rejects(f.call('media.test'),/AIAI_CONNECTION_FAILED/)
})

test('declared limits are enforced before submission and cloud mode accepts only catalog models',async t=>{
 const f=await fixture(t),posts=[]
 const server=await listen(t,gateway({schema:2,version:'gw-2',models:[{...frameCapable,inputs:{},outputs:{ratios:['9:16'],resolutions:['720p'],seconds:{min:6,max:10,step:1}}}]},posts,Buffer.alloc(0)))
 await f.service.call('media.configure',{baseUrl:`http://127.0.0.1:${server.address().port}/v1`,imageModel:'gpt-image-2',videoModel:'kling-video-v3',apiKey:'test-secret'})
 await f.call('media.catalog')
 await assert.rejects(f.call('media.start',{kind:'video',slot:'s1',prompt:'Move',consent:true,durationSeconds:8,operationId:randomUUID()}),/MEDIA_RATIO_UNSUPPORTED/)
 await assert.rejects(f.call('media.start',{kind:'video',slot:'s1',prompt:'Move',consent:true,durationSeconds:8,firstFrameAssetId:'any',operationId:randomUUID()}),/MEDIA_REFERENCE_UNSUPPORTED/)
 await assert.rejects(f.call('media.start',{kind:'video',slot:'s1',prompt:'Move',consent:true,durationSeconds:5,operationId:randomUUID()}),/MEDIA_DURATION_UNSUPPORTED/)
 assert.equal(posts.length,0)
 const store=new CreatorStore(':memory:'),keys=new Map(),root=await mkdtemp(join(tmpdir(),'creator-catalog-cloud-'))
 // Once the gateway publishes a catalog it is the only source: built-ins no longer vouch for unlisted models.
 const cloudService=new ProductionService(store,root,{read:async id=>keys.get(id),write:async(v,id)=>{keys.set(id,v)}},{cloudTransport:()=>async url=>String(url).endsWith('/creator/models')?Response.json({schema:2,version:'c1',models:[{id:'gpt-image-2',kind:'image',status:'experimental',outputs:{ratios:['1:1','16:9'],resolutions:['1024x1024','1792x1024']}},{id:'future-video',kind:'video',status:'experimental',inputs:{image:'base64',firstFrame:true},outputs:{ratios:['9:16'],resolutions:['720p']}}]}):new Response(null,{status:404})})
 t.after(async()=>{cloudService.dispose();await cloudService.idle();store.close();await rm(root,{recursive:true,force:true})})
 await assert.rejects(cloudService.call('media.configure',{mode:'cloud',imageModel:'gpt-image-2',videoModel:'no-such-video'}),/MEDIA_MODEL_UNAVAILABLE/)
 assert.deepEqual(await cloudService.call('media.configure',{mode:'cloud',imageModel:'gpt-image-2',videoModel:'future-video'}),{saved:true})
 await assert.rejects(cloudService.call('media.configure',{mode:'cloud',imageModel:'gpt-image-2',videoModel:'kling-video-v3'}),/MEDIA_MODEL_UNAVAILABLE/)
})

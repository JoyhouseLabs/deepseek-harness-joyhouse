import {createRequire} from 'node:module'
import {VIDEO_TEMPLATES,applyVideoTemplate} from '../packages/joyhouse-dsh-creator/src/video-templates.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts'
import {ProductionService} from '../packages/joyhouse-dsh-creator/src/media.ts'
import {contentKey} from '../packages/joyhouse-dsh-creator/src/media-types.ts'
import {card,probe,command} from '../packages/joyhouse-dsh-creator/src/render.ts'
import {reviewed} from '../packages/joyhouse-dsh-creator/src/workflow.ts'
async function fixture(t,format='video-script'){
 const root=await mkdtemp(join(tmpdir(),'creator-media-')),store=new CreatorStore(':memory:');const keys=new Map();
 const service=new ProductionService(store,root,{read:async id=>keys.get(id),write:async(v,id)=>{keys.set(id,v)}})
 t.after(async()=>{service.dispose();await service.idle();store.close();await rm(root,{recursive:true,force:true})})
 const mutate=(method,d)=>store.mutate(method,{...d,version:store.read().version,operationId:randomUUID()})
 const identityId=mutate('identity.save',{profile:{name:'Demo',platform:'视频号',positioning:'科技',audience:'普通读者',tone:'专业',boundaries:'准确',style:''}}).id
 const topicId=mutate('topic.add',{identityId,title:'测试科技新闻',brief:'Facts'}).id
 const projectId=mutate('project.create',{identityId,topicId,format,referenceIds:[]}).id
 const p=()=>store.read().projects.find(p=>p.id===projectId)
 mutate('project.plan',{identityId,id:projectId,basePlan:null,research:'Checked',outline:'Facts → opinion'})
 mutate('project.save',{identityId,id:projectId,baseRevision:null,content:'这是用于验证的中文内容。'})
 const bases=()=>({identityId,id:projectId,basePlan:p().plans.at(-1).id,baseRevision:p().revisions.at(-1).id,baseStoryboard:p().storyboards?.at(-1)?.id??null,baseLayout:p().layouts?.at(-1)?.id??null})
 if(format==='video-script')mutate('project.storyboard',{...bases(),storyboard:{aspectRatio:'16:9',fps:24,style:'animation',continuity:'蓝色图形',musicDirection:'Soft',shots:[{id:'s1',title:'事实与分析',durationSeconds:1,narration:'这是事实。这是分析。我们把它们清楚区分。',subtitle:'事实与分析分开',visual:'图解',prompt:'Simple diagram',sourceIds:[]}]}})
 else mutate('project.layout',{...bases(),layout:{theme:'editorial',pages:[{id:'p1',title:'标题 <script>',body:'正文 & 事实',imagePrompt:'A diagram',sourceIds:[]}]}})
 const scope=()=>({identityId,projectId,key:contentKey(p())})
 const call=(method,d={})=>service.call(method,{...scope(),...d})
 const start=async(kind,other={})=>{const job=await call('media.start',{kind,operationId:randomUUID(),...other});await service.idle();return service.state(projectId).jobs.find(j=>j.id===job.id)}
 const bind=(a,role)=>call('media.bind',{assetId:a.id,slot:a.slot,role,version:service.state(projectId).version})
 const review=()=>mutate('project.review',{...bases(),checks:{facts:true,sources:true,voice:true},note:'Fixture only'})
 return{root,store,service,mutate,p,bases,scope,call,start,bind,review,projectId}
}
test('real FFmpeg cards + narration + music render, precise recipe export and isolation',async t=>{
 const f=await fixture(t);const generated=await f.start('cards');assert.equal(generated.status,'completed',generated.error)
 let state=f.service.state(f.projectId),visual=state.assets[0];assert.equal(visual.kind,'image');assert.deepEqual(state.bindings,{})
 await f.bind(visual,'visual')
 if(process.platform==='darwin'){const voice=await f.start('voice',{slot:'s1'});assert.equal(voice.status,'completed',voice.error);const a=f.service.state(f.projectId).assets.find(a=>a.id===voice.assets[0]);assert.ok(a.duration>1);await f.bind(a,'voice')}
 const music=join(f.root,'music.wav');await command('ffmpeg',['-loglevel','error','-f','lavfi','-i','sine=frequency=220:duration=2','-y',music])
 const imported=await f.call('media.import',{slot:'music',kind:'audio',base64:(await readFile(music)).toString('base64')});const musicAsset=f.service.state(f.projectId).assets.find(a=>a.id===imported.id);await f.bind(musicAsset,'music')
 const render=await f.start('render');assert.equal(render.status,'completed',render.error)
 state=f.service.state(f.projectId);const output=state.assets.find(a=>a.id===render.assets[0]),info=await probe(f.service.path(f.p(),output));assert.ok(info.video&&info.audio);assert.ok(info.duration>=1)
 await assert.rejects(f.call('media.export',{assetId:output.id}),/REVIEW_REQUIRED/);f.review();assert.equal(reviewed(f.p()),true)
 assert.equal((await f.call('media.export',{assetId:output.id})).mime,'video/mp4')
 assert.match(Buffer.from((await f.call('media.export',{assetId:output.id,format:'srt'})).base64,'base64').toString(),/00:00:00,000 -->/)
 await f.call('media.music',{remove:true,volume:0.12,version:state.version});await assert.rejects(f.call('media.export',{assetId:output.id}),/MEDIA_STALE/)
 await assert.rejects(f.service.call('media.asset',{...f.scope(),identityId:'foreign',assetId:output.id}),/NOT_FOUND/)
 const oldKey=f.scope().key;f.mutate('project.save',{...f.bases(),content:'Changed'});await assert.rejects(f.call('media.start',{kind:'cards',key:oldKey,operationId:randomUUID()}),/MEDIA_STALE/)
 await assert.rejects(f.call('media.bind',{assetId:visual.id,slot:visual.slot,role:'visual',version:f.service.state(f.projectId).version}),/MEDIA_STALE/)
})
test('article layout preserves revisions, safe HTML, explicit media adoption and exact review',async t=>{
 const f=await fixture(t,'article'),job=await f.start('cards');assert.equal(job.status,'completed',job.error)
 const a=f.service.state(f.projectId).assets[0];await f.bind(a,'visual')
 const html=(await f.call('media.html')).html;assert.match(html,/&lt;script&gt;/);assert.match(html,/data:image\/png;base64,/);assert.doesNotMatch(html,/<script>/)
 await assert.rejects(f.call('media.html',{export:true}),/REVIEW_REQUIRED/);f.review();assert.ok((await f.call('media.html',{export:true})).html)
 f.mutate('project.layout',{...f.bases(),layout:{theme:'warm',pages:[{id:'p1',title:'Revised',body:'Revised body',imagePrompt:'',sourceIds:[]}]}})
 assert.equal(reviewed(f.p()),false);assert.equal(f.p().layouts.length,2)
 await assert.rejects(f.bind(a,'visual'),/MEDIA_STALE/)
 await assert.rejects(f.call('media.import',{slot:'p1',kind:'image',base64:Buffer.from('<svg><script/></svg>').toString('base64')}),/INVALID_MEDIA/)
 await assert.rejects(f.call('media.import',{slot:'p1',kind:'video',base64:Buffer.from('#EXTM3U\nhttp://127.0.0.1/secret').toString('base64')}),/INVALID_MEDIA/)
 assert.throws(()=>f.mutate('project.layout',{...f.bases(),layout:{theme:'dark',pages:[{id:'__proto__',title:'bad',body:'bad',imagePrompt:'',sourceIds:[]}]}}),/INVALID_LAYOUT/)
})
test('AIAI submission is idempotent, retains gateway task ID and resumes without POST',async t=>{
 const f=await fixture(t,'article');let posts=0,polls=0,mode='pending';const png=(await card('Test','Test','editorial',300,300)).toString('base64')
 const server=createServer((req,res)=>{res.setHeader('content-type','application/json');if(req.method==='POST'){posts++;res.end(mode==='unknown'?'{}':JSON.stringify({task_id:'gateway-123',status:'pending'}))}else{polls++;res.end(JSON.stringify({task_id:'gateway-123',status:'succeeded',data:[{b64_json:png}]}))}})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)))
 await f.service.call('media.configure',{baseUrl:`http://127.0.0.1:${server.address().port}/api/v1`,imageModel:'test',videoModel:'test',apiKey:'test-secret'})
 assert.equal(JSON.stringify(await f.call('media.config')).includes('test-secret'),false)
 const data={kind:'image',slot:'p1',prompt:'diagram',consent:true,operationId:randomUUID()}
 const job=await f.call('media.start',data);await f.call('media.start',data)
 await assert.rejects(f.call('media.start',{...data,prompt:'changed'}),/OPERATION_CONFLICT/)
 for(let n=0;n<50&&!f.service.state(f.projectId).jobs[0].taskId;n++)await new Promise(r=>setTimeout(r,20))
 await f.call('media.cancel',{id:job.id});await f.service.idle();assert.equal(f.service.state(f.projectId).jobs[0].status,'waiting')
 await f.call('media.resume',{id:job.id});await f.service.idle();assert.equal(posts,1);assert.equal(polls,1);assert.equal(f.service.state(f.projectId).jobs[0].status,'completed')
 assert.equal(f.service.state(f.projectId).assets[0].origin,'gateway')
 mode='unknown';const failed=await f.start('image',{...data,operationId:randomUUID()});assert.equal(failed.status,'unknown');assert.equal(posts,2)
 await assert.rejects(f.call('media.start',{...data,operationId:randomUUID()}),/AIAI_PENDING/);assert.equal(posts,2)
 await f.call('media.reconcile',{id:failed.id,checked:true,taskId:'gateway-123'});await f.call('media.resume',{id:failed.id});await f.service.idle();assert.equal(posts,2)
})
test('recorded WebM normalizes for playback; trim and delay are non-destructive and control rendered audio/subtitles',async t=>{
 const f=await fixture(t),source=join(f.root,'voice.webm');await command('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:duration=3','-c:a','libopus',source]);
 const input=(await readFile(source)).toString('base64'),added=await f.call('media.import',{slot:'s1',kind:'audio',base64:input,recorded:true}),a=f.service.state(f.projectId).assets.find(a=>a.id===added.id);
 assert.equal(a.origin,'browser-recording');assert.equal(a.mime,'audio/mp4');assert.ok(a.duration>=2.9);const original=await readFile(f.service.path(f.p(),a));await f.bind(a,'voice');
 const timing={start:.5,end:1.5,offset:.5,gain:.6,fit:true};const align=(value,more={})=>f.call('media.voice',{slot:'s1',assetId:a.id,version:f.service.state(f.projectId).version,timing:value,...more});
 await align(timing);assert.deepEqual(f.service.state(f.projectId).bindings.s1.voiceTiming,timing);
 for(const patch of [{start:-1},{end:999},{start:2,end:1},{offset:61},{gain:1.1},{end:NaN},{fit:'yes'}])await assert.rejects(align({...timing,...patch}),/INVALID_VOICE_TIMING/);
 await assert.rejects(align(timing,{version:-1}),/CONFLICT/);await assert.rejects(align(timing,{assetId:'foreign'}),/MEDIA_STALE/)
 const cards=await f.start('cards');await f.bind(f.service.state(f.projectId).assets.find(a=>a.id===cards.assets[0]),'visual');const job=await f.start('render');assert.equal(job.status,'completed',job.error);const out=f.service.state(f.projectId).assets.find(a=>a.id===job.assets[0]);assert.ok(Math.abs(out.duration-1.5)<.15,out.duration);f.review();
 const srt=Buffer.from((await f.call('media.export',{assetId:out.id,format:'srt'})).base64,'base64').toString();assert.match(srt,/00:00:00,500 --> 00:00:01,500/);
 // Decode the actual output, not just the filter string: silence precedes speech by the saved offset.
 const raw=join(f.root,'rendered.pcm');await command('ffmpeg',['-loglevel','error','-y','-i',f.service.path(f.p(),out),'-vn','-f','s16le','-ac','1','-ar','8000',raw]);const bytes=await readFile(raw);const rms=(from,to)=>{let sum=0,n=0;for(let i=Math.floor(from*8000)*2;i<Math.min(bytes.length,Math.floor(to*8000)*2);i+=2){sum+=bytes.readInt16LE(i)**2;n++;}return Math.sqrt(sum/n);};assert.ok(rms(0,.35)<20);assert.ok(rms(.75,1.2)>200);
 assert.deepEqual(await readFile(f.service.path(f.p(),a)),original);await align({...timing,offset:1});await assert.rejects(f.call('media.export',{assetId:out.id}),/MEDIA_STALE/);
 await f.bind(a,'voice');assert.equal(f.service.state(f.projectId).bindings.s1.voiceTiming,undefined);await align(timing,{remove:true});assert.equal(f.service.state(f.projectId).bindings.s1.voice,undefined);
})

test('three templates affect real local cards and rendered MP4 frames',async t=>{
 const sharp=createRequire(new URL('../packages/joyhouse-dsh-creator/package.json',import.meta.url))('sharp');
 for(const preset of VIDEO_TEMPLATES){
  const f=await fixture(t);
  f.mutate('project.storyboard',{...f.bases(),storyboard:applyVideoTemplate(f.p().storyboards.at(-1),preset)});
  const job=await f.start('cards');assert.equal(job.status,'completed',job.error);
  const visual=f.service.state(f.projectId).assets.find(a=>a.id===job.assets[0]);
  const expected=preset.background.slice(1).match(/../g).map(v=>parseInt(v,16));
  const pixel=await sharp(f.service.path(f.p(),visual)).extract({left:5,top:5,width:1,height:1}).removeAlpha().raw().toBuffer();
  assert.deepEqual([...pixel],expected);
  await f.bind(visual,'visual');const render=await f.start('render');assert.equal(render.status,'completed',render.error);
  const asset=f.service.state(f.projectId).assets.find(a=>a.id===render.assets[0]);
  const frame=join(f.root,'template-frame.png');await command('ffmpeg',['-loglevel','error','-i',f.service.path(f.p(),asset),'-frames:v','1','-y',frame]);
  const rgb=await sharp(frame).extract({left:5,top:5,width:1,height:1}).removeAlpha().raw().toBuffer();
  assert.ok(expected.every((v,i)=>Math.abs(v-rgb[i])<6),preset.id+' render palette');
  const captionPixel=await sharp(frame).extract({left:5,top:720-preset.captionBottom-10,width:1,height:1}).removeAlpha().raw().toBuffer();
  const overlay=preset.captionBackground.slice(1,7).match(/../g).map(v=>parseInt(v,16));
  assert.ok(overlay.every((v,i)=>Math.abs(v-captionPixel[i])<20),preset.id+' caption palette');
 }
})

test('identity-scoped music/logo libraries reuse owned files; logo renders above captions and changes invalidate exports',async t=>{
 const f=await fixture(t),sharp=createRequire(new URL('../packages/joyhouse-dsh-creator/package.json',import.meta.url))('sharp');
 const patch=await sharp({create:{width:80,height:30,channels:4,background:'#ff0000'}}).png().toBuffer();
 const png=await sharp({create:{width:100,height:50,channels:4,background:'#00000000'}}).composite([{input:patch,left:10,top:10}]).png().toBuffer();
 const imported=await f.call('media.library.import',{kind:'logo',name:'Demo brand',base64:png.toString('base64')});
 const duplicate=await f.call('media.library.import',{kind:'logo',name:'Duplicate',base64:png.toString('base64')});assert.equal(imported.id,duplicate.id);
 let library=await f.call('media.library.list');assert.equal(library.length,1);assert.equal(library[0].name,'Demo brand');
 const second=f.mutate('project.create',{identityId:f.p().identityId,topicId:f.p().topic.id,format:'video-script',referenceIds:[]}).id;
 assert.equal((await f.service.call('media.library.list',{identityId:f.p().identityId,projectId:second}))[0].id,imported.id);
 f.mutate('project.plan',{identityId:f.p().identityId,id:second,basePlan:null,research:'Evidence',outline:'One scene'});
 f.mutate('project.save',{identityId:f.p().identityId,id:second,baseRevision:null,content:'Other project draft'});
 let secondProject=f.store.read().projects.find(p=>p.id===second);
 f.mutate('project.storyboard',{identityId:f.p().identityId,id:second,basePlan:secondProject.plans[0].id,baseRevision:secondProject.revisions[0].id,baseStoryboard:null,storyboard:f.p().storyboards.at(-1)});
 secondProject=f.store.read().projects.find(p=>p.id===second);
 await f.service.call('media.library.use',{identityId:f.p().identityId,projectId:second,key:contentKey(secondProject),version:0,libraryId:imported.id});
 assert.ok(f.service.state(second).logo);assert.equal(f.service.state(f.projectId).logo,undefined);

 const other=f.mutate('identity.save',{profile:{...f.p().profile,name:'Other creator'}}).id;
 const otherTopic=f.mutate('topic.add',{identityId:other,title:'Other',brief:''}).id;
 const otherProject=f.mutate('project.create',{identityId:other,topicId:otherTopic,format:'video-script',referenceIds:[]}).id;
 assert.deepEqual(await f.service.call('media.library.list',{identityId:other,projectId:otherProject}),[]);
 await assert.rejects(f.service.call('media.library.preview',{identityId:other,projectId:otherProject,libraryId:imported.id}),/NOT_FOUND/);
 await assert.rejects(f.call('media.library.preview',{libraryId:'../../private'}),/NOT_FOUND/);
 await assert.rejects(f.call('media.library.import',{kind:'logo',name:'Bad',base64:Buffer.from('<svg><script/></svg>').toString('base64')}),/INVALID_MEDIA/);
 const cards=await f.start('cards');await f.bind(f.service.state(f.projectId).assets.find(a=>a.id===cards.assets[0]),'visual');
 const first=await f.start('render');assert.equal(first.status,'completed',first.error);f.review();const firstAsset=first.assets[0];
 await f.call('media.export',{assetId:firstAsset});
 await f.call('media.library.use',{libraryId:imported.id,version:f.service.state(f.projectId).version});
 await assert.rejects(f.call('media.export',{assetId:firstAsset}),/MEDIA_STALE/);
 let state=await f.call('media.state');assert.ok(state.logo);assert.notEqual(state.currentRecipe,state.assets.find(a=>a.id===firstAsset).recipe);
 await assert.rejects(f.call('media.logo',{...state.logo,width:9,version:state.version}),/INVALID_INPUT/);
 await assert.rejects(f.call('media.logo',{...state.logo,version:state.version-1}),/CONFLICT/);
 const wav=join(f.root,'library-tone.wav');await command('ffmpeg',['-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.4','-y',wav]);
 const music=await f.call('media.library.import',{kind:'music',name:'Test tone',base64:(await readFile(wav)).toString('base64')});
 await f.call('media.library.use',{libraryId:music.id,version:f.service.state(f.projectId).version});
 assert.equal((await f.call('media.asset',{assetId:f.service.state(f.projectId).music})).base64,(await f.call('media.library.preview',{libraryId:music.id})).base64,'reuse must not re-encode library audio');
 const output=await f.start('render');assert.equal(output.status,'completed',output.error);
 const asset=f.service.state(f.projectId).assets.find(a=>a.id===output.assets[0]),frame=join(f.root,'logo-frame.png');
 await command('ffmpeg',['-loglevel','error','-i',f.service.path(f.p(),asset),'-frames:v','1','-y',frame]);
 const pixel=await sharp(frame).extract({left:1100,top:455,width:1,height:1}).removeAlpha().raw().toBuffer();assert.ok(pixel[0]>220&&pixel[1]<35&&pixel[2]<35,'bottom-right logo must appear above captions');
 const transparent=await sharp(frame).extract({left:1068,top:438,width:1,height:1}).removeAlpha().raw().toBuffer();assert.ok(transparent[1]>200,'transparent logo border preserves the background');
 const pcm=join(f.root,'music.pcm');await command('ffmpeg',['-loglevel','error','-i',f.service.path(f.p(),asset),'-vn','-f','s16le','-ac','1','-ar','8000','-y',pcm]);
 const samples=await readFile(pcm);let power=0;for(let i=6000;i<7000;i++)power+=Math.abs(samples.readInt16LE(i*2));assert.ok(power/1000>10,'short music loops into the end of the video');
 state=await f.call('media.state');await f.call('media.logo',{...state.logo,position:'top-left',opacity:.5,version:state.version});
 const adjusted=await f.start('render');assert.equal(adjusted.status,'completed',adjusted.error);
 const adjustedAsset=f.service.state(f.projectId).assets.find(a=>a.id===adjusted.assets[0]);
 await command('ffmpeg',['-loglevel','error','-i',f.service.path(f.p(),adjustedAsset),'-frames:v','1','-y',frame]);
 const translucent=await sharp(frame).extract({left:55,top:55,width:1,height:1}).removeAlpha().raw().toBuffer();assert.ok(translucent[0]>200&&translucent[1]>70&&translucent[1]<180,'logo opacity mixes with the background');
 await assert.rejects(f.call('media.export',{assetId:asset.id}),/MEDIA_STALE/);
 assert.equal((await f.call('media.library.preview',{libraryId:imported.id})).mime,'image/png');
 state=await f.call('media.state');await f.call('media.logo',{remove:true,version:state.version});assert.equal(f.service.state(f.projectId).logo,undefined);
})

test('gateway modes keep credentials separate and old jobs resume against their original URL and key', async t=>{
 const f=await fixture(t,'article');let seen=[],posts=0;
 const server=createServer((req,res)=>{seen.push({url:req.url,key:req.headers.authorization});res.setHeader('content-type','application/json');if(req.method==='POST'){posts++;res.end(JSON.stringify({id:'original',status:'pending'}));}else res.end(JSON.stringify({id:'original',status:'succeeded',data:[{b64_json:png}]}));});
 const png=(await card('Test','Test','editorial',300,300)).toString('base64');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const baseUrl=`http://127.0.0.1:${server.address().port}/v1`;
 await f.call('media.configure',{mode:'custom',baseUrl,imageModel:'image',videoModel:'video',apiKey:'original-secret'});
 const snapshot=(await f.service.config());assert.ok(snapshot.credentialId);
 const job=await f.call('media.start',{kind:'image',slot:'p1',prompt:'Diagram',consent:true,operationId:randomUUID()});
 for(let i=0;i<50&&!f.service.state(f.projectId).jobs[0].taskId;i++)await new Promise(r=>setTimeout(r,20));
 await f.call('media.cancel',{id:job.id});await f.service.idle();
 await f.call('media.configure',{mode:'custom',baseUrl:'https://different.example/v1',imageModel:'new',videoModel:'new',apiKey:'new-secret',protocol:'openai-media-v1'});
 const state=await f.call('media.config');assert.equal(state.mode,'custom');assert.equal(state.custom.configured,true);assert.equal(state.cloud.configured,false);assert.equal(JSON.stringify(state).includes('secret'),false);assert.equal(JSON.stringify(state).includes('credentialId'),false);
 await assert.rejects(f.call('media.configure',{mode:'cloud',apiKey:'upstream-secret'}),/CLOUD_MANAGED_CREDENTIAL/);
 await f.service.credentials.write('cloud-device-token','cloud');
 const privateConfig=JSON.parse(f.store.db.prepare('SELECT document FROM production_config WHERE id=1').get().document);
 privateConfig.cloud.originAddress='47.97.254.14';f.store.db.prepare('UPDATE production_config SET document=? WHERE id=1').run(JSON.stringify(privateConfig));
 await f.call('media.configure',{mode:'cloud',baseUrl:'https://untrusted.example/v1'});
 const cloud=await f.call('media.config');assert.equal(cloud.baseUrl,'https://gateway.joyhouse.chat/v1');assert.equal(cloud.configured,true);assert.equal(cloud.custom.baseUrl,'https://different.example/v1');
 assert.equal((await f.service.config()).originAddress,'47.97.254.14');assert.equal(JSON.stringify(cloud).includes('originAddress'),false);
 await f.call('media.resume',{id:job.id});await f.service.idle();
 assert.equal(f.service.state(f.projectId).jobs[0].status,'completed');assert.equal(posts,1);assert.ok(seen.every(r=>r.key==='Bearer original-secret'));
 await f.call('media.configure',{mode:'custom',baseUrl:cloud.custom.baseUrl,imageModel:'new',videoModel:'new'});
 assert.equal((await f.call('media.config')).configured,true);
 await assert.rejects(f.call('media.configure',{mode:'custom',baseUrl:'https://third.example/v1',imageModel:'new',videoModel:'new'}),/AIAI_KEY_FOR_URL/);
 // v1 configuration and reference remain usable without re-entering the old secret.
 f.store.db.prepare('UPDATE production_config SET document=? WHERE id=1').run(JSON.stringify({baseUrl,imageModel:'legacy',videoModel:'legacy'}));
 await f.service.credentials.write('legacy-secret');const legacy=await f.call('media.config');assert.equal(legacy.mode,'custom');assert.equal(legacy.configured,true);assert.equal(legacy.protocol,'aiai-v1');
});

test('generation freezes shot duration and orientation and never exposes routing snapshots',async t=>{
 const f=await fixture(t);let submitted;
 const server=createServer((req,res)=>{let raw='';req.on('data',d=>raw+=d);req.on('end',()=>{submitted=JSON.parse(raw);res.setHeader('content-type','application/json');res.end(JSON.stringify({id:'original-task',status:'queued'}));});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 await f.call('media.configure',{mode:'custom',baseUrl:`http://127.0.0.1:${server.address().port}/v1`,protocol:'openai-media-v1',imageModel:'gpt-image-2',videoModel:'kling-video-v3',apiKey:'test'});
 await assert.rejects(f.call('media.start',{kind:'video',slot:'s1',prompt:'Test',consent:true,operationId:randomUUID()}),/MEDIA_DURATION_UNSUPPORTED/);
 f.mutate('project.storyboard',{...f.bases(),storyboard:{...f.p().storyboards.at(-1),aspectRatio:'1:1',shots:f.p().storyboards.at(-1).shots.map(s=>({...s,durationSeconds:9}))}});
 const job=await f.call('media.start',{kind:'video',slot:'s1',prompt:'Test',consent:true,operationId:randomUUID()});
 for(let i=0;i<50&&!f.service.state(f.projectId).jobs[0].taskId;i++)await new Promise(r=>setTimeout(r,10));
 await f.call('media.cancel',{id:job.id});await f.service.idle();
 assert.equal(submitted.seconds,'9');assert.equal(submitted.size,'720x720');
 const internal=f.service.state(f.projectId).jobs[0];assert.equal(internal.generation.durationSeconds,9);assert.ok(internal.config.credentialId);
 const state=await f.call('media.state');assert.equal(state.jobs[0].config,undefined);assert.equal(state.jobs[0].inputDigest,undefined);assert.equal(state.jobs[0].generation.durationSeconds,9);
});

test('cloud device token replacement and disconnect retain prior task credentials',async t=>{
 const f=await fixture(t),originalFetch=globalThis.fetch;let expires=0;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://gateway.joyhouse.chat/api/usage/token/');assert.equal(options.redirect,'error');return Response.json({code:true,data:{object:'token_usage',name:'Device',expires_at:expires,total_available:500,unlimited_quota:false,total_used:10,model_limits_enabled:true,model_limits:{'gpt-image-2':true}}});};t.after(()=>{globalThis.fetch=originalFetch;});
 await f.call('media.cloud.connect',{token:'a'.repeat(48)});const first=(await f.service.config());assert.notEqual(first.credentialId,'cloud');assert.equal((await f.call('media.cloud.status')).state,'ready');
 await f.call('media.cloud.connect',{token:'b'.repeat(48)});const second=(await f.service.config());assert.notEqual(first.credentialId,second.credentialId);assert.notEqual(first.revision,second.revision);assert.notEqual(second.revision,second.credentialId);assert.equal(await f.service.credentials.read(first.credentialId),'a'.repeat(48));
 expires=1;await assert.rejects(f.call('media.cloud.connect',{token:'c'.repeat(48)}),/CLOUD_AUTH_EXPIRED/);assert.equal((await f.service.config()).credentialId,second.credentialId);
 await f.call('media.cloud.disconnect');assert.equal((await f.call('media.config')).configured,false);assert.equal(await f.service.credentials.read(second.credentialId),'b'.repeat(48));
});

test('desktop account grants configure media automatically and keep credential references host-side', async t => {
 const f = await fixture(t);
 const reference = 'LIFEOS_MEDIA_GATEWAY_' + 'A'.repeat(24);
 const secret = 'synthetic-media-gateway-key';
 let grant;
 f.service.credentials.accountGrant = async () => grant;
 await f.service.credentials.write('old-custom-key');
 assert.equal((await f.call('media.config')).authorization, 'account');
 assert.equal((await f.call('media.config')).configured, false);
 await f.service.credentials.write(secret, reference);
 grant = JSON.stringify({ reference, expiresAt: Math.floor(Date.now()/1000)+90, imageModel:'gpt-image-2', videoModel:'kling-video-v3' });
 const config = await f.call('media.config');
 assert.equal(config.configured, true);
 assert.equal(config.mode, 'cloud');
 assert.equal(config.imageModel, 'gpt-image-2');
 assert.equal((await f.service.config()).credentialId, reference);
 assert.ok(!JSON.stringify(config).includes(reference));
 assert.ok(!JSON.stringify(config).includes(secret));
 grant = JSON.stringify({...JSON.parse(grant), expiresAt: 1});
 assert.equal((await f.call('media.config')).configured, false);
 assert.equal((await f.call('media.cloud.status')).state, 'disconnected');
 assert.equal(await f.service.credentials.read(reference), secret);
 await f.call('media.configure', {mode:'custom',baseUrl:'https://custom.example/v1',imageModel:'some-image',videoModel:'some-video',apiKey:'explicit'});
 assert.equal((await f.call('media.config')).mode, 'custom');
});

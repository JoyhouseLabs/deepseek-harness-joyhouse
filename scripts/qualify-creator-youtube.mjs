// Isolated official-runtime acceptance. No real user data, model calls or gateway credentials.
import {mkdtemp,mkdir,writeFile,symlink,rm,readFile} from 'node:fs/promises';
import {tmpdir,homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {emptyExperiment} from '../packages/joyhouse-dsh-creator/src/experiment.ts';
import {decisionSeriesTemplate} from '../packages/joyhouse-dsh-creator/src/series-templates.ts';
const root=fileURLToPath(new URL('..',import.meta.url));
const sourceProfile=process.env.JOYHOUSE_QUALIFY_PROFILE_DIR??join(homedir(),'.dsh.dev/profiles/joyhouse');
for(const name of ['index.js','client.js']) {
 const hash=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
 assert.equal(await hash(join(sourceProfile,'node_modules/@joyhouse/dsh-creator/lib',name)),await hash(join(root,'packages/joyhouse-dsh-creator/lib',name)),'Install the built Creator archive before qualification');
}
const home=await mkdtemp(join(tmpdir(),'creator-youtube-runtime-')),profile=join(home,'dsh/profiles/joyhouse');
await mkdir(profile,{recursive:true});
await writeFile(join(profile,'package.json'),JSON.stringify({name:'creator-qualification',private:true,dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@deepseek-ai/dsh-experimental-plugin-market-bundle','@joyhouse/dsh-workbench','@joyhouse/dsh-knowledge','@joyhouse/dsh-creator']}}}));
await symlink(join(sourceProfile,'node_modules'),join(profile,'node_modules'),'dir');
const child=spawn(process.execPath,[join(root,'runtime/node_modules/@deepseek-ai/dsh/lib/bin.js'),'--profile','joyhouse','--host','127.0.0.1','--port','0','--no-open'],{cwd:home,env:{PATH:process.env.PATH,HOME:home,DSH_HOME:join(home,'dsh'),LANG:'C.UTF-8',DO_NOT_TRACK:'1'},stdio:['ignore','pipe','pipe']});
let logs='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>logs=(logs+b).slice(-100000));
try {
 let auth;
 for(let i=0;i<400;i++) {
  if(child.exitCode!==null)throw Error('Runtime exited');
  const launch=logs.replace(/\x1b\[[0-9;]*m/g,'').match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/)?.[1];
  if(launch){const url=new URL(launch),response=await fetch(url,{redirect:'manual'});auth={origin:url.origin,cookie:response.headers.get('set-cookie')?.split(';')[0]};break;}
  await new Promise(r=>setTimeout(r,100));
 }
 assert.ok(auth?.cookie,'Runtime browser authentication');
 async function rpc(method,params={}) {
  const response=await fetch(auth.origin+'/api/joyhouse-creator/call',{method:'POST',headers:{cookie:auth.cookie,origin:auth.origin,'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:randomUUID(),method:'joyhouse-creator/call',payload:{method,params}})});
  assert.equal(response.status,200);const result=(await response.json()).result;if(!result.ok)throw Error(result.error.message);return result.value;
 }
 async function mutate(method,d){return rpc(method,{...d,version:(await rpc('state')).version,operationId:randomUUID()});}
 const identityId=(await mutate('identity.save',{profile:{name:'Synthetic qualification',platform:'YouTube',positioning:'Evidence',audience:'Test',tone:'Clear',boundaries:'No invented facts',style:''}})).id;
 const topicId=(await mutate('topic.add',{identityId,title:'Test chapter workflow',brief:'Synthetic'})).id;
 const projectId=(await mutate('project.create',{identityId,topicId,format:'youtube-video',referenceIds:[]})).id;
 await mutate('project.plan',{identityId,id:projectId,basePlan:null,research:'Synthetic evidence',outline:'Two chapters'});
 await mutate('project.save',{identityId,id:projectId,baseRevision:null,content:'Test draft'});
 let p=(await rpc('state')).projects[0];
 const bases={identityId,id:projectId,basePlan:p.plans[0].id,baseRevision:p.revisions[0].id};
 await mutate('project.storyboard',{...bases,baseStoryboard:null,storyboard:{aspectRatio:'16:9',fps:24,style:'news-explainer',continuity:'Blue',musicDirection:'',chapters:['a','b'].map(id=>({id,title:id,script:'Test',targetSeconds:30})),shots:['a','b'].map(id=>({id:'shot-'+id,chapterId:id,title:'Test',durationSeconds:1,narration:'Test',visual:'Diagram',subtitle:'Test',prompt:'Diagram',sourceIds:[]}))}});
 p=(await rpc('state')).projects[0];const key=[p.revisions[0].id,p.plans[0].id,p.storyboards[0].id].join(':'),scope={identityId,projectId,key};
 async function start(kind){const {id}=await rpc('media.start',{...scope,kind,operationId:randomUUID()});for(let i=0;i<600;i++){const s=await rpc('media.state',scope),job=s.jobs.find(j=>j.id===id);if(job.status!=='running'){assert.equal(job.status,'completed',job.error);return {s,job};}await new Promise(r=>setTimeout(r,100));}throw Error('Render timeout');}
 const cards=await start('cards');
 for(const a of cards.s.assets)await rpc('media.bind',{...scope,version:(await rpc('media.state',scope)).version,slot:a.slot,assetId:a.id,role:'visual'});
 const {s,job}=await start('render'),a=s.assets.find(a=>a.id===job.assets[0]);
 const url=new URL(auth.origin+'/api/joyhouse-creator/media?'+new URLSearchParams({...scope,assetId:a.id}));
 assert.equal((await fetch(url)).status,401,'Anonymous media must be denied');
 const range=await fetch(url,{headers:{cookie:auth.cookie,Range:'bytes=0-31'}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,32);
 const foreign=new URL(url);foreign.searchParams.set('identityId','another-creator');assert.equal((await fetch(foreign,{headers:{cookie:auth.cookie}})).status,404);
 url.searchParams.set('download','1');assert.equal((await fetch(url,{method:'HEAD',headers:{cookie:auth.cookie}})).status,400);
 await mutate('project.review',{...bases,baseStoryboard:p.storyboards[0].id,checks:{facts:true,sources:true,voice:true},note:'Synthetic review'});
 const download=await fetch(url,{method:'HEAD',headers:{cookie:auth.cookie}});assert.equal(download.status,200);assert.equal(Number(download.headers.get('content-length')),a.bytes);
 assert.match((await rpc('media.publication',{...scope,assetId:a.id})).description,/00:01 b/);
 const xId=(await mutate('project.derive',{...bases,baseStoryboard:p.storyboards[0].id,baseLayout:null,format:'x-thread'})).id;
 let xp=(await rpc('state')).projects.find(p=>p.id===xId);
 assert.equal(xp.derivedFrom.projectId,projectId);assert.match(xp.revisions[0].content,/Test/);
 const xb={identityId,id:xId,basePlan:xp.plans[0].id,baseRevision:xp.revisions[0].id};
 const xl={theme:'editorial',xTemplate:'highlights-v1',pages:[{id:'post-1',title:'Internal',body:'中'.repeat(141),imagePrompt:'',sourceIds:[]}]};
 await mutate('project.layout',{...xb,baseLayout:null,layout:xl});
 xp=(await rpc('state')).projects.find(p=>p.id===xId);
 await assert.rejects(mutate('project.review',{...xb,baseLayout:xp.layouts.at(-1).id,checks:{facts:true,sources:true,voice:true},note:''}),/X_POSTS_INVALID/);
 xl.pages[0].body='中'.repeat(140);
 await mutate('project.layout',{...xb,baseLayout:xp.layouts.at(-1).id,layout:xl});
 xp=(await rpc('state')).projects.find(p=>p.id===xId);
 const xs={identityId,projectId:xId,key:[xb.baseRevision,xb.basePlan,xp.layouts.at(-1).id].join(':')};
 await mutate('project.review',{...xb,baseLayout:xp.layouts.at(-1).id,checks:{facts:true,sources:true,voice:true},note:''});
 const textOnly=await rpc('media.x.export',xs);assert.equal(textOnly.posts[0].weightedLength,280);assert.equal(textOnly.posts[0].image,null);
 const xImage=await rpc('media.x.reuse',{...xs,sourceProjectId:projectId,assetId:cards.s.assets[0].id,slot:'post-1'});
 await rpc('media.bind',{...xs,version:(await rpc('media.state',xs)).version,assetId:xImage.id,role:'visual',slot:'post-1'});
 assert.equal((await rpc('media.x.export',xs)).posts[0].image.assetId,xImage.id);
 assert.equal((await rpc('media.export',{...xs,assetId:xImage.id})).mime,'image/png');
 await assert.rejects(rpc('media.x.export',{...xs,identityId:'foreign'}),/NOT_FOUND/);
 const episodePlan=decisionSeriesTemplate();episodePlan.seasons[0].episodes[0].experiment={...emptyExperiment(),status:'verified',optionA:'Synthetic A',optionB:'Synthetic B',expectations:'Synthetic expectations',facts:'Synthetic evidence',result:'Synthetic deferred decision',failures:'Synthetic insufficient evidence',rounds:Array.from({length:3},()=>({input:'Synthetic prompt',output:'Synthetic answer',judgment:'Synthetic assessment',nextQuestion:''}))};
 const seriesId=(await mutate('series.save',{identityId,baseRevision:null,plan:episodePlan})).id;
 const series=(await rpc('state')).series.find(s=>s.id===seriesId);
 const variant={identityId,seriesId,baseSeries:series.revisions[0].id,seasonId:'season-1',episodeId:'episode-1'};
 const channelId=(await mutate('series.variant',{...variant,platform:'wechat-channels'})).id;
 const redId=(await mutate('series.variant',{...variant,platform:'xiaohongshu-video'})).id;
 assert.notEqual(channelId,redId);assert.equal((await mutate('series.variant',{...variant,platform:'wechat-channels'})).id,channelId);
 let cp=(await rpc('state')).projects.find(p=>p.id===channelId);
 await mutate('project.save',{identityId,id:channelId,baseRevision:null,content:'Synthetic series script'});
 cp=(await rpc('state')).projects.find(p=>p.id===channelId);
 const cb={identityId,id:channelId,basePlan:cp.plans[0].id,baseRevision:cp.revisions[0].id,baseStoryboard:null};
 const sb={aspectRatio:'9:16',fps:30,style:'news-explainer',continuity:'Simple',musicDirection:'',shots:[{id:'s1',title:'Test',durationSeconds:1,narration:'Test',visual:'Diagram',subtitle:'Test',prompt:'Diagram',sourceIds:[]}]};
 await assert.rejects(mutate('project.storyboard',{...cb,storyboard:{...sb,shots:[{...sb.shots[0],durationSeconds:60},{...sb.shots[0],id:'s2',durationSeconds:31}]}}),/VIDEO_DURATION_LIMIT/);
 await mutate('project.storyboard',{...cb,storyboard:sb});
 cp=(await rpc('state')).projects.find(p=>p.id===channelId);
 const cs={identityId,projectId:channelId,key:[cb.baseRevision,cb.basePlan,cp.storyboards[0].id].join(':')};
 async function runSeries(kind){const {id}=await rpc('media.start',{...cs,kind,operationId:randomUUID()});for(let i=0;i<600;i++){const state=await rpc('media.state',cs),job=state.jobs.find(j=>j.id===id);if(job.status!=='running'){assert.equal(job.status,'completed',job.error);return{state,job};}await new Promise(r=>setTimeout(r,100));}throw Error('Series render timeout');}
 const sc=await runSeries('cards');
 await rpc('media.bind',{...cs,version:sc.state.version,assetId:sc.state.assets[0].id,slot:'s1',role:'visual'});
 const sr=await runSeries('render'),sa=sr.state.assets.find(a=>a.id===sr.job.assets[0]);assert.ok(sa.duration<2);
 await mutate('project.review',{...cb,baseStoryboard:cp.storyboards[0].id,checks:{facts:true,sources:true,voice:true},note:'Synthetic series review'});
 const seriesUrl=new URL(auth.origin+'/api/joyhouse-creator/media?'+new URLSearchParams({...cs,assetId:sa.id,download:'1'}));
 assert.equal((await fetch(seriesUrl,{method:'HEAD',headers:{cookie:auth.cookie}})).status,200);
 const episodeScope={identityId,seriesId,seasonId:'season-1',episodeId:'episode-1'};
 const shared=await rpc('media.episode.save',{...episodeScope,...cs,assetId:sc.state.assets[0].id,name:'Synthetic evidence card',note:'Generated illustration',redacted:false});
 assert.equal((await rpc('media.episode.list',episodeScope)).length,1);
 await assert.rejects(rpc('media.episode.list',{...episodeScope,identityId:'foreign'}),/NOT_FOUND/);
 const graphicId=(await mutate('series.variant',{...variant,platform:'xiaohongshu'})).id;
 await mutate('project.save',{identityId,id:graphicId,baseRevision:null,content:'Synthetic graphic draft'});
 let gp=(await rpc('state')).projects.find(p=>p.id===graphicId);
 const gb={identityId,id:graphicId,basePlan:gp.plans[0].id,baseRevision:gp.revisions[0].id};
 await mutate('project.layout',{...gb,baseLayout:null,layout:{theme:'editorial',pages:[{id:'p1',title:'Question',body:'Synthetic evidence',imagePrompt:'Diagram',sourceIds:[]}]}});
 gp=(await rpc('state')).projects.find(p=>p.id===graphicId);
 const gs={identityId,projectId:graphicId,key:[gb.baseRevision,gb.basePlan,gp.layouts[0].id].join(':')};
 const copied=await rpc('media.episode.reuse',{...episodeScope,...gs,slot:'p1',assetId:shared.id});
 await rpc('media.bind',{...gs,version:(await rpc('media.state',gs)).version,assetId:copied.id,slot:'p1',role:'visual'});
 await mutate('project.review',{...gb,baseLayout:gp.layouts[0].id,checks:{facts:true,sources:true,voice:true},note:'Synthetic review'});
 for(const scope of [cs,gs]){
  await mutate('project.publication',{identityId,id:scope.projectId,key:scope.key,basePublication:null,fields:{title:'实验记录',coverText:'Fact vs expectation',caption:'Synthetic qualification',tags:'#test',pinnedComment:'Synthetic comment',closingLine:''},confirmed:true});
  const pkg=await rpc('media.release.package',scope);assert.equal(pkg.files.length,1);assert.equal(JSON.parse(pkg.json).status,'local-export-not-published');
  const pid=(await rpc('state')).projects.find(p=>p.id===scope.projectId).publications.at(-1).id;
  const link=new URL(auth.origin+'/api/joyhouse-creator/media?'+new URLSearchParams({...scope,assetId:pkg.files[0].assetId,publicationId:pid,download:'1'}));
  const response=await fetch(link,{method:'HEAD',headers:{cookie:auth.cookie}});assert.equal(response.status,200);assert.ok(response.headers.get('content-disposition').includes(encodeURIComponent('实验记录')));
 }
 const updated=structuredClone(series.revisions[0]);updated.seasons[0].episodes[0].evidence='Updated evidence';
 await mutate('series.save',{identityId,id:seriesId,baseRevision:series.revisions[0].id,plan:updated});
 const revision=(await rpc('state')).series.find(s=>s.id===seriesId).revisions.at(-1);
 await mutate('series.sync',{...cb,seriesId,baseSeries:revision.id});
 const synced=(await rpc('state')).projects.find(p=>p.id===channelId);assert.equal(synced.revisions[0].content,'Synthetic series script');assert.equal(synced.plans.length,2);
 const red=(await rpc('state')).projects.find(p=>p.id===redId);assert.equal(red.plans.length,1);assert.equal(red.revisions.length,0);
 assert.equal((await fetch(seriesUrl,{method:'HEAD',headers:{cookie:auth.cookie}})).status,400,'Sync invalidates old exports');
 console.log(JSON.stringify({officialRuntime:true,episodeSharedAssets:true,episodeGraphicVersion:true,episodePublicationPackages:true,seriesWorkflow:true,seriesDurationCaps:true,seriesRender:true,seriesSyncIsolation:true,xWorkflow:true,xWeightedLimit:true,xImageReuse:true,installedArtifactMatches:true,youtubeWorkflow:true,render1080p:true,authenticatedRange:true,anonymousDenied:true,identityIsolation:true,reviewedDownload:true,publicationTimeline:true}));
} catch(e) {console.error(e.message);process.exitCode=1;}
finally {const closed=once(child,'close');child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),5000);if(child.exitCode===null)await closed;clearTimeout(timer);await rm(home,{recursive:true,force:true});}

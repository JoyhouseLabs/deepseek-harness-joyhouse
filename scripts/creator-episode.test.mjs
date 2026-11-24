import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {CreatorStore} from '../packages/joyhouse-dsh-creator/src/store.ts';
import {ProductionService} from '../packages/joyhouse-dsh-creator/src/media.ts';
import {decisionSeriesTemplate} from '../packages/joyhouse-dsh-creator/src/series-templates.ts';
import {experiment,experimentGaps,emptyExperiment} from '../packages/joyhouse-dsh-creator/src/experiment.ts';
import {seriesChanged,episodePlatform} from '../packages/joyhouse-dsh-creator/src/series.ts';
import {contentKey} from '../packages/joyhouse-dsh-creator/src/media-types.ts';
import {publicationReady} from '../packages/joyhouse-dsh-creator/src/publication.ts';
import {prompt} from '../packages/joyhouse-dsh-creator/src/prompts.ts';
import {command} from '../packages/joyhouse-dsh-creator/src/render.ts';
const require=createRequire(new URL('../packages/joyhouse-dsh-creator/package.json',import.meta.url)),sharp=require('sharp');
const fields={title:'期望 vs 事实',coverText:'两张清单',caption:'This is a synthetic test.',tags:'#AI',pinnedComment:'What did you learn?',closingLine:''};
const verified=()=>({...emptyExperiment(),status:'verified',optionA:'A',optionB:'B',expectations:'Expected benefit',facts:'Observed conditions',result:'Decision deferred until more evidence',failures:'The first question was underspecified',rounds:Array.from({length:3},(_,i)=>({input:'Actual prompt '+i,output:'Actual response '+i,judgment:'Checked claim '+i,nextQuestion:'Resolve an unknown'}))});
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'creator-episode-')),store=new CreatorStore(':memory:'),media=new ProductionService(store,root,{read:async()=>undefined,write:async()=>{}});
 t.after(async()=>{media.dispose();await media.idle();store.close();await rm(root,{recursive:true,force:true});});
 const mutate=(method,d)=>store.mutate(method,{...d,version:store.read().version,operationId:randomUUID()});
 const profile={name:'Synthetic',platform:'Both',positioning:'Evidence',audience:'Readers',tone:'Clear',boundaries:'No invention',style:''};
 const identityId=mutate('identity.save',{profile}).id;
 const plan=decisionSeriesTemplate();plan.seasons[0].episodes[0].experiment=verified();
 const seriesId=mutate('series.save',{identityId,baseRevision:null,plan}).id;
 const series=()=>store.read().series[0],p=id=>store.read().projects.find(p=>p.id===id);
 const variant=(platform,episodeId='episode-1')=>mutate('series.variant',{identityId,seriesId,baseSeries:series().revisions.at(-1).id,seasonId:'season-1',episodeId,platform}).id;
 const scope={identityId,seriesId,seasonId:'season-1',episodeId:'episode-1'};
 const mediaScope=id=>({identityId,projectId:id,key:contentKey(p(id))});
 const call=(id,m,d={})=>media.call(m,{...mediaScope(id),...d});
 const bases=id=>({identityId,id,basePlan:p(id).plans.at(-1).id,baseRevision:p(id).revisions.at(-1)?.id??null,baseStoryboard:p(id).storyboards?.at(-1)?.id??null,baseLayout:p(id).layouts?.at(-1)?.id??null});
 function prepare(id){mutate('project.save',{identityId,id,baseRevision:null,content:'A real record will be entered here.'});if(p(id).format==='xiaohongshu')mutate('project.layout',{...bases(id),layout:{theme:'editorial',pages:[{id:'page-1',title:'Question',body:'Evidence',imagePrompt:'Diagram',sourceIds:[]}]}});else mutate('project.storyboard',{...bases(id),storyboard:{aspectRatio:'9:16',fps:30,style:'news-explainer',continuity:'',musicDirection:'',shots:[{id:'s1',title:'Question',durationSeconds:1,narration:'Evidence',visual:'Diagram',subtitle:'Evidence',prompt:'Diagram',sourceIds:[]}]}});}
 const review=id=>mutate('project.review',{...bases(id),checks:{facts:true,sources:true,voice:true},note:''});
 const publication=(id,confirmed=true)=>mutate('project.publication',{identityId,id,key:contentKey(p(id)),basePublication:p(id).publications?.at(-1)?.id??null,fields,confirmed});
 const start=async(id,kind)=>{const job=await call(id,'media.start',{kind,operationId:randomUUID()});await media.idle();const found=media.state(id).jobs.find(j=>j.id===job.id);assert.equal(found.status,'completed',found.error);return found;};
 return{root,store,media,mutate,identityId,seriesId,series,p,variant,scope,mediaScope,call,bases,prepare,review,publication,start,profile};
}
test('experiment schema preserves dialogue, rejects invalid shapes and starts the season with an unverified experiment',()=>{
 const e=decisionSeriesTemplate().seasons[0].episodes[0];assert.doesNotMatch(e.title,/总纲|宣言/);assert.equal(e.experiment.status,'planned');assert.equal(e.experiment.result,'');assert.equal(e.experiment.rounds.length,3);
 assert.ok(experimentGaps(e.experiment).length>0);assert.deepEqual(experimentGaps(verified()),[]);assert.equal(experiment(verified()).rounds[2].output,'Actual response 2');
 assert.throws(()=>experiment({...verified(),rounds:[]}),/INVALID_EXPERIMENT/);assert.throws(()=>experiment({...verified(),status:'invented'}),/INVALID_EXPERIMENT/);
});
test('three platform versions share frozen experiment facts but retain independent drafts and source updates',async t=>{
 const f=await fixture(t),wx=f.variant('wechat-channels'),red=f.variant('xiaohongshu-video'),graphic=f.variant('xiaohongshu');
 assert.equal(f.variant('xiaohongshu'),graphic);assert.equal(f.p(graphic).format,'xiaohongshu');assert.equal(f.p(graphic).videoPlatform,undefined);assert.equal(episodePlatform(f.p(graphic)),'xiaohongshu');
 const g=f.p(graphic),text=prompt('draft',g.profile,g.references,'',g);assert.match(text,/图文过程版/);assert.match(text,/Actual prompt 2/);assert.match(text,/不能补造三轮对话/);assert.match(text,/结尾.*计入视频总时长/);
 f.prepare(wx);f.prepare(graphic);assert.equal(f.p(red).revisions.length,0);
 const plan=structuredClone(f.series().revisions.at(-1));plan.seasons[0].episodes[0].experiment.result='Revised, checked result';
 f.mutate('series.save',{identityId:f.identityId,id:f.seriesId,baseRevision:plan.id,plan});
 for(const id of [wx,red,graphic])assert.equal(seriesChanged(f.p(id),f.series()),true);
 f.mutate('series.sync',{...f.bases(graphic),seriesId:f.seriesId,baseSeries:f.series().revisions.at(-1).id});
 assert.equal(f.p(graphic).series.snapshot.episode.experiment.result,'Revised, checked result');assert.equal(seriesChanged(f.p(wx),f.series()),true);assert.equal(f.p(graphic).revisions.length,1);
});
test('shared assets import locally, isolate episodes and identities, copy independently and support saving generated assets',async t=>{
 const f=await fixture(t),wx=f.variant('wechat-channels'),graphic=f.variant('xiaohongshu'),other=f.variant('xiaohongshu','episode-2');for(const id of [wx,graphic,other])f.prepare(id);
 const png=await sharp({create:{width:80,height:80,channels:4,background:'#2468aa80'}}).png().toBuffer();
 const imported=await f.media.call('media.episode.import',{...f.scope,name:'Round one screenshot',note:'Manually redacted',redacted:true,kind:'image',base64:png.toString('base64')});
 const list=await f.media.call('media.episode.list',f.scope);assert.equal(list.length,1);assert.equal(list[0].redacted,true);assert.ok(!JSON.stringify(list).includes(f.root));
 const use=async(id,slot)=>f.media.call('media.episode.reuse',{...f.scope,...f.mediaScope(id),assetId:imported.id,slot});
 const a=await use(wx,'s1'),b=await use(graphic,'page-1');assert.notEqual(a.id,b.id);assert.deepEqual(f.media.state(wx).bindings,{});assert.deepEqual(f.media.state(graphic).bindings,{});
 await assert.rejects(use(other,'page-1'),/NOT_FOUND/);await assert.rejects(f.media.call('media.episode.list',{...f.scope,identityId:'foreign'}),/NOT_FOUND/);await assert.rejects(f.media.call('media.episode.preview',{...f.scope,assetId:'../../private'}),/NOT_FOUND/);
 const bytes=id=>readFile(f.media.path(f.p(id),f.media.state(id).assets[0]));assert.deepEqual(await bytes(wx),await bytes(graphic));
 await f.start(wx,'cards');const generated=f.media.state(wx).assets.at(-1);
 await f.media.call('media.episode.save',{...f.scope,...f.mediaScope(wx),assetId:generated.id,name:'Generated diagram',note:'Illustration',redacted:false});assert.equal((await f.media.call('media.episode.list',f.scope)).length,2);
 const audioFile=join(f.root,'tone.wav');await command('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:duration=1',audioFile]);
 const audio=await f.media.call('media.episode.import',{...f.scope,name:'Synthetic recording',note:'Test',kind:'audio',base64:(await readFile(audioFile)).toString('base64')});
 await assert.rejects(f.media.call('media.episode.reuse',{...f.scope,...f.mediaScope(graphic),slot:'page-1',assetId:audio.id}),/INVALID_MEDIA/);
 const voice=await f.media.call('media.episode.reuse',{...f.scope,...f.mediaScope(wx),slot:'s1',assetId:audio.id});const original=await f.media.call('media.episode.preview',{...f.scope,assetId:audio.id});assert.equal((await readFile(f.media.path(f.p(wx),f.media.state(wx).assets.find(a=>a.id===voice.id)))).toString('base64'),original.base64,'Reusing normalized recording does not re-encode it');
});
test('publication packages require current review, confirmed copy, verified records and selected media; downloads retain names and stale protection',async t=>{
 const f=await fixture(t),wx=f.variant('wechat-channels'),graphic=f.variant('xiaohongshu');
 for(const id of [wx,graphic]){f.prepare(id);f.publication(id);assert.equal(publicationReady(f.p(id)),false);await assert.rejects(f.call(id,'media.release.package'),/REVIEW_REQUIRED/);f.review(id);await assert.rejects(f.call(id,'media.release.package'),/PUBLICATION_MEDIA_REQUIRED/);await f.start(id,'cards');const asset=f.media.state(id).assets[0];await f.call(id,'media.bind',{slot:asset.slot,assetId:asset.id,role:'visual',version:f.media.state(id).version});}
 await f.start(wx,'render');
 for(const id of [wx,graphic]){const pkg=await f.call(id,'media.release.package');assert.equal(pkg.files.length,1);assert.equal(JSON.parse(pkg.json).status,'local-export-not-published');assert.match(pkg.text,/What did you learn/);assert.ok(pkg.files[0].filename.includes(fields.title));
 const url=new URL('http://localhost/api/joyhouse-creator/media?'+new URLSearchParams({...f.mediaScope(id),assetId:pkg.files[0].assetId,publicationId:f.p(id).publications.at(-1).id,download:'1'}));
 const response=await f.media.stream(new Request(url,{method:'HEAD'}));assert.equal(response.status,200);assert.ok(response.headers.get('content-disposition').includes(encodeURIComponent(fields.title)));
 f.publication(id,false);await assert.rejects(f.media.stream(new Request(url,{method:'HEAD'})),/PUBLICATION_REQUIRED/);await assert.rejects(f.call(id,'media.release.package'),/PUBLICATION_REQUIRED/);f.publication(id,true);
 }
 assert.throws(()=>f.mutate('project.publication',{identityId:f.identityId,id:wx,key:contentKey(f.p(wx)),basePublication:null,fields,confirmed:true}),/CONFLICT/);
 const plan=structuredClone(f.series().revisions.at(-1));plan.seasons[0].episodes[0].experiment.status='recorded';f.mutate('series.save',{identityId:f.identityId,id:f.seriesId,baseRevision:plan.id,plan});await assert.rejects(f.call(wx,'media.release.package'),/SERIES_CONFLICT/);
 f.mutate('series.sync',{...f.bases(wx),seriesId:f.seriesId,baseSeries:f.series().revisions.at(-1).id});assert.equal(publicationReady(f.p(wx)),false);
});

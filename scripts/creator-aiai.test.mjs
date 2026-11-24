import test from 'node:test'
import assert from 'node:assert/strict'
import {AiaiGenerationProviderAdapter,runtimeGenerationConfiguration}from'../packages/joyhouse-dsh-creator/src/aiai.ts'
import {downloadMedia,downloadGatewayVideo}from'../packages/joyhouse-dsh-creator/src/media-download.ts'
import {cloudGatewayFetch} from '../packages/joyhouse-dsh-creator/src/gateway-transport.ts'
test('deployment origin transport restricts credential-bearing requests to the cloud API', async()=>{
 assert.equal(cloudGatewayFetch(),fetch);
 for(const value of ['example.com','47.97.254.14/path','::1'])assert.throws(()=>cloudGatewayFetch(value),/INVALID_GATEWAY_ORIGIN/);
 const pinned=cloudGatewayFetch('47.97.254.14');
 for(const url of ['http://gateway.joyhouse.chat/v1/models','https://other.example/v1/models','https://gateway.joyhouse.chat/admin','https://user:pass@gateway.joyhouse.chat/v1/models'])await assert.rejects(pinned(url),/INVALID_GATEWAY_ORIGIN/);
 await assert.rejects(pinned('https://gateway.joyhouse.chat/v1/models',{body:new FormData()}),/INVALID_GATEWAY_REQUEST/);
 await assert.rejects(pinned('https://gateway.joyhouse.chat/v1/models',{signal:AbortSignal.abort()}),e=>e.name==='AbortError');
});
test('ported AIAI adapter maps Kling options and retains authenticated gateway handles',async()=>{
 const adapter=new AiaiGenerationProviderAdapter(),config=runtimeGenerationConfiguration('https://aiai.ac/api/v1','gpt-image-2','kling-video-v3'),requests=[]
 const options={apiKey:'test',config,fetch:async(url,init)=>{requests.push({url,init});return Response.json(init.method==='POST'?{task_id:'1234567890123456789',status:'pending'}:{task_id:'11111111-1111-4111-8111-111111111111',model:'kling-video-v3',status:'running'})}}
 const start=await adapter.start({kind:'video',prompt:'Diagram',durationSeconds:5,resolution:'720p',aspectRatio:'9:16'},options)
 assert.equal(JSON.parse(requests[0].init.body).quality,'std');assert.equal(requests[0].init.redirect,'error')
 const poll=await adapter.poll('video',start.taskId,options);assert.equal(poll.taskId,start.taskId);assert.ok(requests[1].url.endsWith('/video/1234567890123456789/result'))
 await assert.rejects(adapter.start({kind:'video',prompt:'Diagram',resolution:'4k'},options),e=>e.submissionOutcome==='not-submitted');assert.equal(requests.length,2)
 await assert.rejects(adapter.poll('image','correct',{...options,fetch:async()=>Response.json({task_id:'wrong',status:'running'})}),/different task/)
 const signal=AbortSignal.abort();await assert.rejects(adapter.start({kind:'image',prompt:'Diagram'},{...options,signal}),e=>e.submissionOutcome==='not-submitted');assert.equal(requests.length,2)
})
test('media downloader rejects local addresses and protocol redirects before downloading',async()=>{
 for(const url of ['http://127.0.0.1/image','https://127.0.0.1/image','https://10.0.0.1/image','https://[::1]/image','https://user:pass@example.com/image','file:///etc/passwd'])await assert.rejects(downloadMedia(url,new AbortController().signal),/INVALID_MEDIA_URL/)
})

test('OpenAI media adapter uses distinct video routes and request fields',async()=>{
 const adapter=new AiaiGenerationProviderAdapter(), config=runtimeGenerationConfiguration('https://gateway.example/v1','image','video','openai-media-v1');const requests=[];
 assert.equal(runtimeGenerationConfiguration('https://gateway.example','image','video','openai-media-v1').baseUrl,'https://gateway.example/v1');
 const options={apiKey:'device-token',config,fetch:async(url,init)=>{requests.push({url,init});return Response.json({id:'video-1',status:'in_progress'});}};
 await adapter.start({kind:'video',prompt:'Diagram',durationSeconds:5,aspectRatio:'9:16'},options);
 assert.equal(requests[0].url,'https://gateway.example/v1/videos');assert.deepEqual(JSON.parse(requests[0].init.body),{model:'video',prompt:'Diagram',seconds:'5',size:'720x1280'});
 await adapter.poll('video','video-1',options);assert.equal(requests[1].url,'https://gateway.example/v1/videos/video-1');
 await adapter.start({kind:'image',prompt:'Diagram'},options);assert.equal(requests[2].url,'https://gateway.example/v1/images/generations');
});

test('completed OpenAI video resolves authenticated content, without forwarding secrets to asset redirects',async()=>{
 const adapter=new AiaiGenerationProviderAdapter(),config=runtimeGenerationConfiguration('https://gateway.example/v1','image','video','openai-media-v1');
 const done=await adapter.poll('video','video-1',{apiKey:'token',config,fetch:async()=>Response.json({id:'video-1',status:'completed'})});
 assert.equal(done.status,'succeeded');assert.equal(done.provider,'openai-media-v1');assert.equal(done.outputs[0].contentTaskId,'video-1');
 const bytes=await downloadGatewayVideo(config.baseUrl,'video-1','token',new AbortController().signal,async(url,init)=>{assert.equal(url.href,'https://gateway.example/v1/videos/video-1/content');assert.equal(init.headers.Authorization,'Bearer token');assert.equal(init.redirect,'manual');return new Response(new Uint8Array([1,2,3]));});assert.deepEqual(bytes,Buffer.from([1,2,3]));
 await assert.rejects(downloadGatewayVideo(config.baseUrl,'../secret','token',new AbortController().signal),/INVALID_MEDIA_URL/);
 await assert.rejects(downloadGatewayVideo(config.baseUrl,'video-1','token',new AbortController().signal,async()=>new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}})),/INVALID_MEDIA_URL/);
});

test('media adapter preserves square video and portrait image requests',async()=>{
 const adapter=new AiaiGenerationProviderAdapter(),config=runtimeGenerationConfiguration('https://gateway.example/v1','gpt-image-2','kling-video-v3','openai-media-v1');let body;
 const options={config,apiKey:'synthetic',fetch:async(_url,init)=>{body=JSON.parse(init.body);return Response.json({id:'task',status:'queued'});}};
 await adapter.start({kind:'video',prompt:'test',aspectRatio:'1:1',durationSeconds:9},options);assert.equal(body.size,'720x720');assert.equal(body.seconds,'9');
 await adapter.start({kind:'image',prompt:'test',aspectRatio:'9:16',resolution:'1024x1792'},options);assert.equal(body.size,'1024x1792');assert.equal(body.aspect_ratio,undefined);
});

test('a definite wallet rejection is distinguishable from other media gateway 403 responses', async () => {
 const adapter = new AiaiGenerationProviderAdapter();
 const config = runtimeGenerationConfiguration('https://gateway.example/v1','gpt-image-2','kling-video-v3','openai-media-v1');
 const options = { config, apiKey:'synthetic' };
 for (const error of [{ code:'insufficient_user_quota' }, { error:{ code:'insufficient_user_quota' } }]) {
  const fetch = async () => Response.json(error,{status:403});
  await assert.rejects(adapter.start({kind:'image',prompt:'Synthetic'},{...options,fetch}),
   e => e.insufficientWallet && e.submissionOutcome === 'rejected');
 }
 const fetch = async () => Response.json({error:{code:'model_access_denied'}},{status:403});
 await assert.rejects(adapter.start({kind:'image',prompt:'Synthetic'},{...options,fetch}),
  e => e.insufficientWallet === false && e.submissionOutcome === 'rejected');
});

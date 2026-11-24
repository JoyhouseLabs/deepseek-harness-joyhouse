import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudAuthorization} from '../packages/joyhouse-dsh-creator/src/cloud-authorization.ts';
import {cloudMediaPrices} from '../packages/joyhouse-dsh-creator/src/media-pricing.ts';
test('cloud authorization handles actual gateway envelopes, revoked credentials, expiry and account limits',async()=>{
 const data={object:'token_usage',name:'Device',expires_at:0,total_available:100,total_used:7,unlimited_quota:true,model_limits_enabled:true,model_limits:{'gpt-image-2':true,'denied':false},user_quota:{total_available:0}};
 const call=patch=>cloudAuthorization('synthetic',undefined,async(url,init)=>{assert.equal(url,'https://gateway.joyhouse.chat/api/usage/token/');assert.equal(init.redirect,'error');return Response.json({code:true,data:{...data,...patch}});});
 let result=await call({});assert.equal(result.state,'exhausted');assert.equal(result.available,null);assert.equal(result.accountAvailable,0);assert.deepEqual(result.models,['gpt-image-2']);
 result=await call({expires_at:1,user_quota:{total_available:100}});assert.equal(result.state,'expired');
 result=await call({unlimited_quota:false,total_available:100,user_quota:undefined});assert.equal(result.state,'ready');assert.equal(result.accountAvailable,null);
 for(const status of [401,403])await assert.rejects(cloudAuthorization('synthetic',undefined,async()=>new Response(null,{status})),/CLOUD_AUTH_INVALID/);
 await assert.rejects(cloudAuthorization('synthetic',undefined,async()=>Response.json({code:false,data})),/CLOUD_UNREACHABLE/);
 await assert.rejects(cloudAuthorization('synthetic',undefined,async()=>Response.json({code:true,data:{...data,total_used:'7'}})),/CLOUD_UNREACHABLE/);
});
test('pricing drops invalid or unreachable catalog entries instead of quoting zero',async()=>{
 const valid={id:'image',kind:'image',currency:'CNY',unit:'image',rates:{'1:1':.1,'9:16':.2,'16:9':.3},private:'must not pass through'};
 const prices=await cloudMediaPrices(undefined,async(url,init)=>{assert.equal(url,'https://gateway.joyhouse.chat/v1/creator/catalog');assert.equal(init.redirect,'error');return Response.json({schema:1,models:[valid,{...valid,id:'negative',rates:{...valid.rates,'1:1':-1}},{...valid,id:'foreign-currency',currency:'USD'}]});});
 assert.equal(prices.length,1);assert.equal(prices[0].private,undefined);
 assert.deepEqual(await cloudMediaPrices(undefined,async()=>{throw Error('offline')}),[]);
});

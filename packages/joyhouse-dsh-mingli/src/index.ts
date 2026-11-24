import type { Context } from '@deepseek-ai/cordis';
import { clientRequestSchema } from '@deepseek-ai/dsh-client-connection';
import type {} from '@deepseek-ai/dsh-host-webserver';
import { MingliService } from './service.ts';
import { MingliError } from './contracts.ts';
import { registerTools } from './tools.ts';
export const name='joyhouse-mingli';
export const inject=['connection','webServer','tools','approval'];
export function apply(ctx:Context):void {
  if (!['127.0.0.1','localhost','::1','[::1]'].includes(ctx.webServer.host) || ctx.connection.allowsRemoteAuthorities) throw new Error('MINGLI_LOOPBACK_REQUIRED');
  const service=new MingliService();
  registerTools(ctx,service);
  ctx.connection.fetch.register({path:'/api/joyhouse-mingli/call',methods:['POST'],requestBody:'buffered',async fetch(request){
    if(request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json')return new Response(null,{status:415});
    const text=await request.text();if(Buffer.byteLength(text)>20000)return new Response(null,{status:413});
    let raw:unknown;try{raw=JSON.parse(text)}catch{return new Response(null,{status:400})}
    const message=clientRequestSchema.safeParse(raw);
    if(!message.success || message.data.method!=='joyhouse-mingli/call')return new Response(null,{status:400});
    const payload=message.data.payload as {method?:unknown;params?:unknown}|null;
    if(!payload || typeof payload.method!=='string')return new Response(null,{status:400});
    let result;
    try {result={ok:true,value:payload.method==='status'?await service.status(request.signal):await service.call(payload.method,payload.params,request.signal)}}
    catch(error){result={ok:false,error:{code:'internal',message:error instanceof MingliError?error.message:'SERVICE_UNAVAILABLE',details:{}}}}
    return Response.json({type:'server-response',rpcId:message.data.rpcId,result},{headers:{'Cache-Control':'no-store'}});
  }});
}

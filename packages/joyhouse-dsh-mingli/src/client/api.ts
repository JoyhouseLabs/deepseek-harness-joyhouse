import type { ClientConnectionRpc } from '@deepseek-ai/dsh-client-connection/client';
export type ClientApi = <T>(method:string, params?:unknown, signal?:AbortSignal)=>Promise<T>;
export function createApi(connection:ClientConnectionRpc):ClientApi {
  return async function<T>(method:string,params:unknown={},signal?:AbortSignal):Promise<T>{
    const result=await connection.call('/api','joyhouse-mingli/call',{method,params},signal);
    if(!result.ok)throw new Error(result.error.message);return result.value as T;
  };
}

import { cloudGatewayFetch } from './gateway-transport.ts';
import { fail } from './contracts.ts';
export interface CloudAuthorization { state:'ready'|'expired'|'exhausted'; name:string; expiresAt:number; available:number|null; used:number; accountAvailable:number|null; models:string[]; modelLimited:boolean; unlimited:boolean }
export async function cloudAuthorization(token:string, originAddress?:string, transport:typeof fetch=cloudGatewayFetch(originAddress)):Promise<CloudAuthorization> {
    let response:Response;
    try { response=await transport('https://gateway.joyhouse.chat/api/usage/token/',{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(15000)}); }
    catch { return fail('CLOUD_UNREACHABLE'); }
    if ([401,403].includes(response.status)) return fail('CLOUD_AUTH_INVALID');
    if (!response.ok) return fail('CLOUD_UNREACHABLE');
    let body;try { body=await response.json(); } catch { return fail('CLOUD_UNREACHABLE'); }
    const d=body?.data;
    if (body?.code !== true || d?.object !== 'token_usage' || typeof d.unlimited_quota !== 'boolean' || !Number.isFinite(d.expires_at) || !Number.isFinite(d.total_available) || !Number.isFinite(d.total_used)) return fail('CLOUD_UNREACHABLE');
    const account=Number.isFinite(d.user_quota?.total_available)?d.user_quota.total_available:null;
    const expired=d.expires_at>0 && d.expires_at<=Date.now()/1000;
    const exhausted=(!d.unlimited_quota && d.total_available<=0) || (account!==null && account<=0);
    return {state:expired?'expired':exhausted?'exhausted':'ready',name:String(d.name??'').slice(0,100),expiresAt:d.expires_at,available:d.unlimited_quota?null:d.total_available,used:d.total_used,accountAvailable:account,unlimited:d.unlimited_quota,modelLimited:d.model_limits_enabled===true,models:d.model_limits_enabled?Object.keys(d.model_limits??{}).filter(k=>d.model_limits[k]===true).slice(0,100):[]};
}

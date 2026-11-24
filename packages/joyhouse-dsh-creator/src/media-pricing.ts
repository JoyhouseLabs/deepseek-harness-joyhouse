import { cloudGatewayFetch } from './gateway-transport.ts';
import type { MediaRatio } from './media-options.ts';
export interface MediaPrice { id:string;kind:'image'|'video';currency:'CNY';unit:'image'|'second';rates:Record<MediaRatio,number> }
export async function cloudMediaPrices(originAddress?:string,transport:typeof fetch=cloudGatewayFetch(originAddress)):Promise<MediaPrice[]> {
    try {
        const response=await transport('https://gateway.joyhouse.chat/v1/creator/catalog',{redirect:'error',signal:AbortSignal.timeout(5000)});
        if (!response.ok) return [];
        const data=await response.json();if(data?.schema!==1 || !Array.isArray(data.models) || data.models.length>100)return [];
        return data.models.filter((p:MediaPrice)=>typeof p.id==='string' && p.id.length<=256 && p.currency==='CNY' && ((p.kind==='image' && p.unit==='image') || (p.kind==='video' && p.unit==='second')) && ['1:1','9:16','16:9'].every(r=>Number.isFinite(p.rates?.[r as MediaRatio]) && p.rates[r as MediaRatio]>=0)).map((p:MediaPrice)=>({id:p.id,kind:p.kind,currency:p.currency,unit:p.unit,rates:{'1:1':p.rates['1:1'],'9:16':p.rates['9:16'],'16:9':p.rates['16:9']}}));
    } catch {return [];}
}

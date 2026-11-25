import { cloudGatewayFetch } from './gateway-transport.ts';
import type { MediaRatio } from './media-options.ts';
// A ratio without a rate has no quote for the size the studio requests; the studio then shows no price for it.
export interface MediaPrice { id:string;kind:'image'|'video';currency:'CNY';unit:'image'|'second';rates:Partial<Record<MediaRatio,number>> }
const RATIOS:MediaRatio[]=['1:1','9:16','16:9'];
/** A price is quoted only when every ratio carries a finite, non-negative rate; anything else is dropped, never read as zero. */
export function parseMediaPrice(value:unknown):MediaPrice|null {
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const p=value as Record<string,unknown>,rates=p.rates as Record<string,unknown>|undefined;
    if(typeof p.id!=='string'||p.id.length>256||p.currency!=='CNY'||!((p.kind==='image'&&p.unit==='image')||(p.kind==='video'&&p.unit==='second'))||!RATIOS.every(r=>Number.isFinite(rates?.[r])&&Number(rates?.[r])>=0))return null;
    return {id:p.id,kind:p.kind,currency:p.currency,unit:p.unit,rates:{'1:1':rates!['1:1']! as number,'9:16':rates!['9:16']! as number,'16:9':rates!['16:9']! as number}};
}
export async function cloudMediaPrices(originAddress?:string,transport:typeof fetch=cloudGatewayFetch(originAddress)):Promise<MediaPrice[]> {
    try {
        const response=await transport('https://gateway.joyhouse.chat/v1/creator/catalog',{redirect:'error',signal:AbortSignal.timeout(5000)});
        if (!response.ok) return [];
        const data=await response.json();if(data?.schema!==1 || !Array.isArray(data.models) || data.models.length>100)return [];
        const models:unknown[]=data.models;
        return models.map(parseMediaPrice).filter((price):price is MediaPrice=>price!==null);
    } catch {return [];}
}

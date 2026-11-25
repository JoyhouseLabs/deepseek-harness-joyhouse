import { BUILTIN_CATALOG } from './catalog.ts';
import type { CatalogModel } from './catalog.ts';
import type { MediaPrice } from './media-pricing.ts';
export type MediaRatio = '1:1' | '9:16' | '16:9';
export interface MediaCapability { id:string; kind:'image'|'video'; ratios:MediaRatio[]; minSeconds?:number; maxSeconds?:number; resolutions:string[] }
/** Legacy shape of the built-in descriptors for the connection test; the catalog is the single source. */
export const MEDIA_CAPABILITIES: MediaCapability[] = BUILTIN_CATALOG.models.flatMap(model=>model.kind!=='image'&&model.kind!=='video'?[]:[{id:model.id,kind:model.kind,ratios:model.outputs.ratios,resolutions:model.outputs.resolutions,...(model.outputs.seconds?{minSeconds:model.outputs.seconds.min,maxSeconds:model.outputs.seconds.max}:{})}]);
export interface GenerationSpec { aspectRatio:MediaRatio; resolution:string; durationSeconds?:number }
export function generationSpec(kind:'image'|'video', ratio:MediaRatio, seconds:number):GenerationSpec {
    if (!['1:1','9:16','16:9'].includes(ratio)) throw new Error('MEDIA_PARAMETERS_INVALID');
    return {aspectRatio:ratio,resolution:kind==='video'?'720p':ratio==='9:16'?'1024x1792':ratio==='16:9'?'1792x1024':'1024x1024',...(kind==='video'?{durationSeconds:seconds}:{})};
}

// The request sizes the studio sends for 720p video; they match the gateway adapter's size mapping.
const VIDEO_SIZES: Record<MediaRatio, string> = { '1:1': '720x720', '9:16': '720x1280', '16:9': '1280x720' };

/** Reference prices for the studio: per ratio, one unit at the exact size the studio requests. */
export function mediaPrice(model: CatalogModel): MediaPrice | null {
    const price = model.price;
    if (!price || model.kind !== 'image' && model.kind !== 'video') return null;
    const rates: Partial<Record<MediaRatio, number>> = {};
    for (const ratio of ['1:1', '9:16', '16:9'] as const) {
        const size = model.kind === 'image' ? generationSpec('image', ratio, 0).resolution : VIDEO_SIZES[ratio];
        // A price for another size of the same shape is not the price of this request, so it is never substituted.
        const quoted = price.sizes.find(item => item.size === size);
        if (quoted) rates[ratio] = quoted.price;
    }
    return Object.keys(rates).length ? { id: model.id, kind: model.kind, currency: 'CNY', unit: price.unit, rates } : null;
}

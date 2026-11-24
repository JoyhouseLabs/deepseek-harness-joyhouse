import { BUILTIN_CATALOG } from './catalog.ts';
export type MediaRatio = '1:1' | '9:16' | '16:9';
export interface MediaCapability { id:string; kind:'image'|'video'; ratios:MediaRatio[]; minSeconds?:number; maxSeconds?:number; resolutions:string[] }
/** Legacy shape of the built-in descriptors for the connection test; the catalog is the single source. */
export const MEDIA_CAPABILITIES: MediaCapability[] = BUILTIN_CATALOG.models.flatMap(model=>model.kind!=='image'&&model.kind!=='video'?[]:[{id:model.id,kind:model.kind,ratios:model.outputs.ratios,resolutions:model.outputs.resolutions,...(model.outputs.seconds?{minSeconds:model.outputs.seconds.min,maxSeconds:model.outputs.seconds.max}:{})}]);
export interface GenerationSpec { aspectRatio:MediaRatio; resolution:string; durationSeconds?:number }
export function generationSpec(kind:'image'|'video', ratio:MediaRatio, seconds:number):GenerationSpec {
    if (!['1:1','9:16','16:9'].includes(ratio)) throw new Error('MEDIA_PARAMETERS_INVALID');
    return {aspectRatio:ratio,resolution:kind==='video'?'720p':ratio==='9:16'?'1024x1792':ratio==='16:9'?'1792x1024':'1024x1024',...(kind==='video'?{durationSeconds:seconds}:{})};
}

/** Reviewed adapter capabilities. Unknown custom models remain explicitly unverified. */
export type MediaRatio = '1:1' | '9:16' | '16:9';
export interface MediaCapability { id:string; kind:'image'|'video'; ratios:MediaRatio[]; minSeconds?:number; maxSeconds?:number; resolutions:string[] }
export const MEDIA_CAPABILITIES: MediaCapability[] = [
    {id:'gpt-image-2',kind:'image',ratios:['1:1','9:16','16:9'],resolutions:['1024x1024','1024x1792','1792x1024']},
    {id:'kling-video-v3',kind:'video',ratios:['1:1','9:16','16:9'],minSeconds:4,maxSeconds:15,resolutions:['720p']},
];
export interface GenerationSpec { aspectRatio:MediaRatio; resolution:string; durationSeconds?:number }
export function generationSpec(kind:'image'|'video', ratio:MediaRatio, seconds:number):GenerationSpec {
    if (!['1:1','9:16','16:9'].includes(ratio)) throw new Error('MEDIA_PARAMETERS_INVALID');
    return {aspectRatio:ratio,resolution:kind==='video'?'720p':ratio==='9:16'?'1024x1792':ratio==='16:9'?'1792x1024':'1024x1024',...(kind==='video'?{durationSeconds:seconds}:{})};
}

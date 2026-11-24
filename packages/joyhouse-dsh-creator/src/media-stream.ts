import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';

// Only called after owner authentication and project/asset authorization. No caller-controlled file paths.
export async function streamMedia(request: Request, file: string, mime: string, filename: string, download: boolean): Promise<Response> {
    const size = (await stat(file)).size;
    let start=0,end=size-1,status=200;
    const range=request.headers.get('range');
    if(range) {
        const match=/^bytes=(\d*)-(\d*)$/.exec(range);
        if(!match || (!match[1]&&!match[2])) return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
        if(!match[1]) { const suffix=Number(match[2]); if(!Number.isSafeInteger(suffix)||suffix<=0)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});start=Math.max(0,size-suffix); }
        else {start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),end):end;}
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
        status=206;
    }
    const headers:Record<string,string>={'Content-Type':mime,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`${download?'attachment':'inline'}; filename="download"; filename*=UTF-8''${encodeURIComponent(filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}`};
    if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
    if(request.method==='HEAD')return new Response(null,{status,headers});
    const stream=createReadStream(file,{start,end,highWaterMark:256*1024});
    const abort=()=>stream.destroy();request.signal.addEventListener('abort',abort,{once:true});stream.once('close',()=>request.signal.removeEventListener('abort',abort));
    if(request.signal.aborted)abort();
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>,{status,headers});
}

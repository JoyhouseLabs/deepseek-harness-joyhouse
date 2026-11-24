import { MingliError, input, object, type Status, type Method, type Report, type BirthResolution } from './contracts.ts';

const PATHS: Record<Method,string> = { bazi_chart:'/v1/bazi/chart', ziwei_chart:'/v1/ziwei/chart', mingli_analysis:'/v1/analysis', mingli_interpretation:'/v1/interpretations' };
export class MingliService {
  private readonly origin: string;
  private readonly token: string;
  private readonly send: typeof fetch;
  constructor(env: NodeJS.ProcessEnv = process.env, send: typeof fetch = fetch) {
    this.send = send;
    this.token = env.MINGLI_SERVICE_TOKEN ?? '';
    try {
      const url=new URL(env.MINGLI_SERVICE_URL ?? 'http://127.0.0.1:8316');
      if (url.username || url.password || url.search || url.hash || url.pathname!=='/' || (url.protocol!=='https:' && !(url.protocol==='http:' && ['127.0.0.1','[::1]','localhost'].includes(url.hostname)))) throw new Error();
      this.origin=url.origin;
    } catch { throw new MingliError('INVALID_CONFIGURATION') }
    if (this.token && !/^[\x21-\x7e]{32,}$/.test(this.token)) throw new MingliError('INVALID_CONFIGURATION');
  }
  async status(signal?: AbortSignal): Promise<Status> {
    if (!this.token) return { configured:false };
    const meta=await this.request('/v1/meta',undefined,signal);
    return {configured:true, interpretation_available:meta.interpretation_available===true, interpretation_model:typeof meta.interpretation_model==='string'?meta.interpretation_model:null};
  }
  async call(method: string, raw: unknown, signal?: AbortSignal): Promise<Report> {
    if (!Object.hasOwn(PATHS,method)) throw new MingliError('UNKNOWN_METHOD');
    const data=input(raw), {kind,birth_input,...chart}=data.chart;
    if (method==='bazi_chart' && kind!=='bazi' || method==='ziwei_chart' && kind!=='ziwei') throw new MingliError('INVALID_INPUT');
    if (method==='mingli_interpretation' && data.consent!==true) throw new MingliError('CONSENT_REQUIRED');
    let resolution:BirthResolution|undefined;
    if(birth_input){
      const value=await this.request('/v1/birth/resolve',birth_input,signal);
      if(value.schema_version!=='1'||typeof value.birth_time!=='string'||!Number.isFinite(Date.parse(value.birth_time))||value.timezone!==birth_input.timezone)throw new MingliError('INVALID_RESPONSE');
      resolution=value as unknown as BirthResolution;chart.birth_time=resolution.birth_time;
    }
    if(signal?.aborted)throw new MingliError('CANCELLED');
    const normalized={kind,...chart};
    const payload=method.endsWith('_chart')?chart:method==='mingli_analysis'?{chart:normalized}:{chart:normalized,...data.question?{question:data.question}:{},language:data.language??'zh-CN',...data.history?.length?{history:data.history}:{}};
    const result=await this.request(PATHS[method as Method],payload,signal);
    if (result.schema_version!=='1' || (method.endsWith('_chart') && !object(result.chart)) || (method==='mingli_analysis' && (!object(result.chart)||!Array.isArray(result.evidence)))
      || (method==='mingli_interpretation' && (!object(result.analysis) || !['completed','failed','unavailable'].includes(String(result.status))))) throw new MingliError('INVALID_RESPONSE');
    return {...result,...resolution?{birth_resolution:resolution}:{}} as unknown as Report;
  }
  private async request(path: string, payload?: unknown, signal?: AbortSignal): Promise<Record<string,unknown>> {
    if (!this.token) throw new MingliError('NOT_CONFIGURED');
    const body=payload===undefined?undefined:JSON.stringify(payload);
    if (body && Buffer.byteLength(body)>16384) throw new MingliError('INPUT_LIMIT');
    const deadline=AbortSignal.timeout(path==='/v1/interpretations'?135000:15000);
    const combined=signal?AbortSignal.any([signal,deadline]):deadline;
    try {
      const response=await this.send(this.origin+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/json'},...(body?{body}:{}),redirect:'error',signal:combined});
      if (!response.ok) {
        if(response.status===422&&path==='/v1/birth/resolve'){
          const detail=await this.readBody(response);
          const code=object(detail.error)?detail.error.code:undefined;
          throw new MingliError(typeof code==='string'&&['invalid_lunar_date','invalid_solar_date','nonexistent_local_time','ambiguous_local_time','unsupported_date'].includes(code)?code:'INVALID_INPUT');
        }
        await response.body?.cancel();
        if(response.status===404&&path==='/v1/birth/resolve')throw new MingliError('SERVICE_UPDATE_REQUIRED');
        throw new MingliError(response.status===422?'INVALID_INPUT':response.status===401?'SERVICE_AUTH_FAILED':'SERVICE_UNAVAILABLE');
      }
      return await this.readBody(response);
    } catch(error) {
      if (error instanceof MingliError)throw error;
      throw new MingliError(signal?.aborted?'CANCELLED':deadline.aborted?'SERVICE_TIMEOUT':'SERVICE_UNAVAILABLE');
    }
  }
  private async readBody(response:Response):Promise<Record<string,unknown>> {
      if (!response.body) throw new MingliError('INVALID_RESPONSE');
      const reader=response.body.getReader();let size=0;const chunks:Uint8Array[]=[];
      try { while(true) { const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024)throw new MingliError('INVALID_RESPONSE');chunks.push(value) } }
      finally { await reader.cancel().catch(()=>{});reader.releaseLock() }
      const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!object(value))throw new MingliError('INVALID_RESPONSE');return value;
  }
}

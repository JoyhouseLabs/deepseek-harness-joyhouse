export type Kind = 'bazi' | 'ziwei';
export type Method = 'bazi_chart' | 'ziwei_chart' | 'mingli_analysis' | 'mingli_interpretation';
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export const CITY_ZONES = ['Asia/Shanghai','Asia/Tokyo','Europe/Paris','Europe/London','Asia/Hong_Kong','Asia/Taipei','Asia/Singapore','Asia/Seoul','America/New_York','America/Los_Angeles','Australia/Sydney','Pacific/Auckland','Asia/Dubai','Asia/Kolkata'] as const;
export interface BirthInput {
  calendar: 'solar' | 'lunar'; year:number; month:number; day:number; hour:number; minute:number; second:number;
  leap_month:boolean; timezone:typeof CITY_ZONES[number]; occurrence?:'earlier'|'later';
}
export interface BirthResolution { schema_version:'1'; input:BirthInput; birth_time:string; local_solar_time:string; beijing_time:string; timezone:string; utc_offset:string; daylight_saving:boolean; ambiguous:boolean; tzdata_version:string }
export interface ChartInput {
  kind: Kind;
  birth_time?: string;
  birth_input?: BirthInput;
  late_zi: 'next_day' | 'same_day';
  gender?: 0 | 1;
  options?: Record<string, string | boolean>;
}
export interface ConversationTurn { question:string; answer:string }
export interface ReadingInput { history?:ConversationTurn[]; chart: ChartInput; question?: string; language?: 'zh-CN' | 'en'; consent?: boolean }
export interface Evidence { id: string; kind: string; title: string; data: Record<string, Json>; sources: string[] }
export interface ChartResult { schema_version: '1'; chart: Record<string, Json>; calculation: Record<string, Json>; engine: Json }
export interface Analysis { schema_version: '1'; kind: Kind; chart: ChartResult; evidence: Evidence[]; limitations: string[]; chart_sha256: string }
export interface Reading {
  summary: { text: string; evidence_ids: string[] };
  sections: { title: string; text: string; evidence_ids: string[] }[];
  reflection_questions: string[]; limitations: string[];
}
export interface Interpretation { schema_version: '1'; status: 'completed' | 'failed' | 'unavailable'; analysis: Analysis; interpretation: Reading | null; error: {code: string} | null }
export type Report = (ChartResult | Analysis | Interpretation) & { birth_resolution?:BirthResolution };
export interface Status { configured: boolean; interpretation_available?: boolean; interpretation_model?: string | null }
export class MingliError extends Error {}
export function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value) }
export function input(value: unknown): ReadingInput {
  if (!object(value) || Object.keys(value).some(k => !['chart','question','language','consent','history'].includes(k)) || !object(value.chart)) throw new MingliError('INVALID_INPUT');
  const c=value.chart;
  if (Object.keys(c).some(k => !['kind','birth_time','birth_input','late_zi','gender','options'].includes(k)) || !['bazi','ziwei'].includes(String(c.kind)) || !['next_day','same_day'].includes(String(c.late_zi))) throw new MingliError('INVALID_INPUT');
  if(c.birth_input!==undefined){
    if(c.birth_time!==undefined)throw new MingliError('INVALID_INPUT');
    validateBirthInput(c.birth_input);
  }else if(typeof c.birth_time!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(c.birth_time)||!Number.isFinite(Date.parse(c.birth_time)))throw new MingliError('INVALID_INPUT');
  if (c.kind==='ziwei' ? c.gender!==0 && c.gender!==1 : c.gender!==undefined || c.options!==undefined) throw new MingliError('INVALID_INPUT');
  if (c.options!==undefined && !object(c.options)) throw new MingliError('INVALID_INPUT');
  if (value.question!==undefined && (typeof value.question!=='string' || !value.question.trim() || value.question.length>1500)) throw new MingliError('INVALID_INPUT');
  if (value.language!==undefined && !['zh-CN','en'].includes(String(value.language))) throw new MingliError('INVALID_INPUT');
  if(value.history!==undefined){
    if(!Array.isArray(value.history)||value.history.length>3)throw new MingliError('INVALID_INPUT');
    for(const turn of value.history){
      if(!object(turn)||Object.keys(turn).some(k=>!['question','answer'].includes(k)))throw new MingliError('INVALID_INPUT');
      for(const [key,max] of [['question',200],['answer',500]] as const)if(typeof turn[key]!=='string'||!turn[key].trim()||turn[key].length>max)throw new MingliError('INVALID_INPUT');
    }
  }
  if (value.consent!==undefined && typeof value.consent!=='boolean') throw new MingliError('INVALID_INPUT');
  return value as unknown as ReadingInput;
}
export function validateBirthInput(value:unknown):asserts value is BirthInput {
  if(!object(value)||Object.keys(value).some(k=>!['calendar','year','month','day','hour','minute','second','leap_month','timezone','occurrence'].includes(k)))throw new MingliError('INVALID_INPUT');
  if(!['solar','lunar'].includes(String(value.calendar))||!CITY_ZONES.includes(value.timezone as typeof CITY_ZONES[number])||typeof value.leap_month!=='boolean'||(value.calendar==='solar'&&value.leap_month))throw new MingliError('INVALID_INPUT');
  for(const [key,min,max]of [['year',1899,2100],['month',1,12],['day',1,value.calendar==='lunar'?30:31],['hour',0,23],['minute',0,59],['second',0,59]] as const){const n=value[key];if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw new MingliError('INVALID_INPUT')}
  if(value.occurrence!==undefined&&!['earlier','later'].includes(String(value.occurrence)))throw new MingliError('INVALID_INPUT');
}

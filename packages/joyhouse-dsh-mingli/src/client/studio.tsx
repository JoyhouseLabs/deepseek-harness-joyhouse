import { useEffect,useRef,useState } from 'react';
import type { ReactNode } from 'react';
import { input, type Kind,type Method,type ReadingInput,type Report,type Status,type Interpretation,type ChartInput } from '../contracts.ts';
import type { ClientApi } from './api.ts';
import { errorKey,type Key,type Translate } from './locales.ts';
import { Results, ReadingContent } from './results.tsx';
import { CSS } from './styles.ts';
import { BirthFields } from './birth-fields.tsx';
import { birthFromForm, birthIssues, EMPTY_BIRTH, type BirthIssues } from './birth-form.ts';
type Saved={report:Report;snapshot:ReadingInput};
type Turn={question:string;report:Interpretation};
type Thread={chart:ChartInput;language:string;turns:Turn[]};
const DEFAULT_OPTIONS={leap:'next',kuiyue_bingding:'酉',changsheng:'book',tongxing:true,daxian_start:'ming',sihua_ren:'天府',miaowang:'juan3'};
const CHOICES:Record<string,[string,Key|null][]>= {leap:[['next','leap_next'],['half','leap_half'],['same','leap_same']],kuiyue_bingding:[['酉',null],['戌',null]],changsheng:[['book','book'],['yinyang','yinyang']],tongxing:[['true','yes'],['false','no']],daxian_start:[['ming','ming'],['next','next_palace']],sihua_ren:[['天府',null],['左辅',null]],miaowang:[['juan3','juan3'],['juan2','juan2']]};
export function Studio({api,t,controls}:{api:ClientApi;t:Translate;controls:ReactNode;close:()=>void}):React.JSX.Element {
  const [kind,setKind]=useState<Kind>('bazi'),[birth,setBirth]=useState(EMPTY_BIRTH),[gender,setGender]=useState(''),[late,setLate]=useState<'next_day'|'same_day'>('next_day');
  const [options,setOptions]=useState<Record<string,string|boolean>>(DEFAULT_OPTIONS),[questions,setQuestions]=useState<Record<Kind,string>>({bazi:'',ziwei:''}),[language,setLanguage]=useState<'zh-CN'|'en'>('zh-CN');
  const [reports,setReports]=useState<Partial<Record<Kind,Saved>>>({}),[threads,setThreads]=useState<Partial<Record<Kind,Thread>>>({});
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState<Key|null>(null),[busy,setBusy]=useState(false);
  const [issues,setIssues]=useState<BirthIssues>({}),[pending,setPending]=useState<Method|null>(null);
  const fields=useRef<HTMLElement|null>(null);
  useEffect(()=>{fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()},[issues]);
  const active=useRef<AbortController|null>(null),check=useRef<AbortController|null>(null),latest=useRef<HTMLDivElement|null>(null);
  const question=questions[kind],thread=threads[kind];
  useEffect(()=>()=>{active.current?.abort();check.current?.abort()},[]);
  useEffect(()=>{latest.current?.scrollIntoView?.({block:'nearest',behavior:'auto'})},[kind,thread?.turns.length]);
  async function connect():Promise<void>{
    check.current?.abort();const controller=new AbortController();check.current=controller;setError(null);
    try {const next=await api<Status>('status',{},controller.signal);if(!controller.signal.aborted)setStatus(next)}
    catch(e){if(!controller.signal.aborted)setError(errorKey(e instanceof Error?e.message:null))}
  }
  function current():ReadingInput {
    return input({chart:{kind,birth_input:birthFromForm(birth),late_zi:late,...kind==='ziwei'?{gender:gender===''?null:Number(gender),options}:{}}});
  }
  function matches(value:Thread,chart:ChartInput):boolean{return JSON.stringify(value.chart)===JSON.stringify(chart)&&value.language===language}
  let continuing=false;try{continuing=!!thread&&matches(thread,current().chart)}catch{/* Incomplete birth fields start a new context. */}
  async function run(method:Method):Promise<void>{
    if(active.current)return;
    const errors=birthIssues(birth);
    if(kind==='ziwei'&&gender==='')errors.gender='birthGenderRequired';
    setIssues(errors);
    if(Object.keys(errors).length){setError('invalid');return}
    let payload:ReadingInput,previous:Thread|undefined;
    try {
      payload=current();
      if(method==='mingli_interpretation'){
        previous=thread&&matches(thread,payload.chart)?thread:undefined;
        if(previous&&!question.trim())return;
        const history=previous?.turns.slice(-3).map(turn=>({question:turn.question.slice(0,200),answer:[turn.report.interpretation!.summary.text,...turn.report.interpretation!.sections.map(s=>`${s.title}: ${s.text}`)].join('\n').slice(0,500)}));
        payload=input({...payload,...question.trim()?{question:question.trim()}:{},language,consent:true,...history?.length?{history}:{}});
      }
    }catch{setError('invalid');return}
    const controller=new AbortController();active.current=controller;setBusy(true);setPending(method);setError(null);
    try {
      const report=await api<Report>(method,payload,controller.signal);
      if(!controller.signal.aborted){
        setReports(prev=>({...prev,[payload.chart.kind]:{report,snapshot:payload}}));
        if(method==='mingli_interpretation'&&'status' in report&&report.status==='completed'&&report.interpretation){
          const turn={question:payload.question??t('defaultQuestion'),report};
          setThreads(prev=>({...prev,[payload.chart.kind]:{chart:payload.chart,language:payload.language!,turns:[...previous?.turns??[],turn]}}));
          setQuestions(prev=>({...prev,[payload.chart.kind]:''}));
        }
      }
    }catch(e){if(!controller.signal.aborted)setError(errorKey(e instanceof Error?e.message:null))}
    finally{if(active.current===controller){active.current=null;setBusy(false);setPending(null)}}
  }
  function cancel():void{active.current?.abort();active.current=null;setBusy(false);setPending(null);setError('CANCELLED')}
  const saved=reports[kind];let stale=false;
  if(saved){try{stale=JSON.stringify(saved.snapshot.chart)!==JSON.stringify(current().chart)||('status' in saved.report&&saved.snapshot.language!==language)}catch{stale=true}}
  return <div className="mingli"><style>{CSS}</style><header><div><h1>{t('entry')}</h1><small>{t('subtitle')}</small></div>{controls}</header>
    <main><div className="topbar"><nav aria-label={t('entry')}>{(['bazi','ziwei'] as const).map(k=><button key={k} type="button" aria-pressed={kind===k} onClick={()=>{setKind(k);setError(null);setIssues({})}}>{t(k)}</button>)}</nav>
      <div className="connection"><button type="button" onClick={()=>void connect()}>{t('connect')}</button>{status&&<span role="status">{t(!status.configured?'unconfigured':status.interpretation_available?'connected':'noModel')}</span>}</div></div>
    {error&&<p className="notice" role="alert">{t(error)}</p>}
    <div className="columns"><section ref={fields} className="inputs card"><fieldset disabled={busy}><legend>{t('birthDetails')}</legend><p className="muted intro">{t('birthHint')}</p>
      <BirthFields value={birth} errors={issues} onChange={next=>{setBirth(next);setError(null);setIssues({})}} ambiguous={error==='ambiguous_local_time'} t={t}/>
      {kind==='ziwei'&&<label>{t('gender')}<select data-field="gender" aria-invalid={!!issues.gender} aria-describedby={issues.gender?'mingli-gender-error':undefined} value={gender} onChange={e=>{setGender(e.target.value);setIssues({});setError(null)}}><option value="">{t('choose')}</option><option value="0">{t('male')}</option><option value="1">{t('female')}</option></select>{issues.gender&&<small id="mingli-gender-error" className="field-error">{t(issues.gender)}</small>}</label>}
      <details className="advanced"><summary>{t('calculationSettings')}</summary><div className="details-body">
        <label>{t('late')}<select value={late} onChange={e=>setLate(e.target.value as typeof late)}><option value="next_day">{t('next')}</option><option value="same_day">{t('same')}</option></select></label>
        {kind==='ziwei'&&Object.entries(CHOICES).map(([name,choices])=><label key={name}>{t(name as Key)}<select value={String(options[name])} onChange={e=>setOptions({...options,[name]:name==='tongxing'?e.target.value==='true':e.target.value})}>{choices.map(([value,label])=><option key={value} value={value}>{label?t(label):value}</option>)}</select></label>)}
        <p className="muted">{t('cityBasis')}</p>
      </div></details>
      <div className="actions calculate"><button className="primary" type="button" onClick={()=>void run(kind==='bazi'?'bazi_chart':'ziwei_chart')}>{t(pending==='bazi_chart'||pending==='ziwei_chart'?'calculatingChart':'chart')}</button><button type="button" onClick={()=>void run('mingli_analysis')}>{t(pending==='mingli_analysis'?'analyzingRules':'analysis')}</button></div>
      <p className="muted compact">{t('noAiForChart')}</p>
    </fieldset></section>
    <div className="output">
      {saved?<Results {...saved} showReading={!thread} stale={stale} t={t}/>:<section className="empty card"><span className="empty-mark" aria-hidden="true">◎</span><h2>{t('emptyTitle')}</h2><p>{t('empty')}</p></section>}
      <section className="conversation card" aria-label={t('conversation')}><div className="actions conversation-heading"><div><h2>{t('conversation')}</h2><small>{t('conversationHint')}</small></div>{thread&&<button type="button" disabled={busy} onClick={()=>{setThreads(prev=>({...prev,[kind]:undefined}));setQuestions(prev=>({...prev,[kind]:''}));setError(null)}}>{t('newConversation')}</button>}</div>
        {thread&&!continuing&&<p className="notice">{t('contextChanged')}</p>}
        <div className="turns" role="log" aria-label={t('conversation')} aria-live="polite">{thread?.turns.map((turn,i)=><article className="turn" key={i}><p className="user-message"><small>{t('you')} · {i+1}</small>{turn.question}</p><div className="assistant-message"><small>DeepSeek</small><ReadingContent reading={turn.report.interpretation!} t={t}/></div></article>)}<div ref={latest}/></div>
        <fieldset disabled={busy} className="composer"><label>{t(continuing?'followupQuestion':'question')}<textarea data-field="question" value={question} maxLength={1500} placeholder={t(continuing?'followupPlaceholder':'questionPlaceholder')} onChange={e=>setQuestions(prev=>({...prev,[kind]:e.target.value}))}/></label>
          <div className="actions compose-actions"><select aria-label={t('readingLanguage')} value={language} onChange={e=>setLanguage(e.target.value as typeof language)}><option value="zh-CN">简体中文</option><option value="en">English</option></select><button type="button" className="primary" disabled={continuing&&!question.trim()} onClick={()=>void run('mingli_interpretation')}>{t(continuing?'sendFollowup':'interpret')} · DeepSeek</button></div>
          <p className="muted compact">{t('privacy')}</p>
        </fieldset>
        {busy&&<div className="notice" role="status"><div className="actions"><span>{t('busy')}</span><button type="button" onClick={cancel}>{t('cancel')}</button></div><small>{t('cancelNote')}</small></div>}
      </section><p className="muted limit-note">{t('limit')}</p>
    </div></div></main></div>;
}

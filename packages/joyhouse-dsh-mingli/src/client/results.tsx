import type { Analysis, ChartResult, Interpretation, Json, ReadingInput, Reading, Report } from '../contracts.ts';
import type { Translate } from './locales.ts';
import { errorKey } from './locales.ts';
import { CITY_LABELS } from './birth-fields.tsx';
import type { BirthInput } from '../contracts.ts';
const pretty=(value:unknown)=>JSON.stringify(value,null,2);
export function Results({report,snapshot,stale,t,showReading=true}:{report:Report;snapshot:ReadingInput;stale:boolean;t:Translate;showReading?:boolean}):React.JSX.Element {
  const reading='status' in report?report as Interpretation:null;
  const analysis=reading?.analysis??('evidence' in report?report as Analysis:null);
  const chart:ChartResult=analysis?.chart??report as ChartResult;
  const c=chart.chart;
  function download():void {
    const url=URL.createObjectURL(new Blob([pretty({input:snapshot,result:report})],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=`mingli-${snapshot.chart.kind}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="results card" aria-label={t('result')}>
    <div className="actions"><h2>{t('result')}</h2><button type="button" onClick={download}>{t('download')}</button></div>
    {stale&&<p role="status" className="notice">{t('stale')}</p>}
    {report.birth_resolution&&<div className="notice"><p>{t('convertedSolar')}：{report.birth_resolution.local_solar_time.replace('T',' ')} · {t(CITY_LABELS[report.birth_resolution.timezone as BirthInput['timezone']]??'cityTimezone')}</p><p>{t('calculatedBeijing')}：{report.birth_resolution.beijing_time.slice(0,19).replace('T',' ')}</p>{report.birth_resolution.daylight_saving&&<small>{t('dstApplied')}</small>}</div>}
    <details><summary>{t('snapshot')}</summary><pre>{pretty({chart:snapshot.chart,...snapshot.question?{question:snapshot.question}:{},...snapshot.language?{language:snapshot.language}:{}})}</pre></details>
    <div className="chart-card">
      {typeof c.bazi==='string'?<><h3>{c.bazi}</h3><p>{t('dayMaster')}：{String(c.day_master??'')}</p></>:<p>{t('mingPalace')}：{String(c.ming??'')} · {t('shenPalace')}：{String(c.shen??'')} · {String(c.ju_name??'')}</p>}
      {Array.isArray(c.palaces)&&<div className="palaces">{c.palaces.map((p:Json,i)=>{
        if(!p||typeof p!=='object'||Array.isArray(p))return null;
        return <article key={i}><h3>{String(p.name)} · {String(p.gan)}{String(p.zhi)}</h3><p>{Array.isArray(p.stars)?p.stars.map(s=>s&&typeof s==='object'&&!Array.isArray(s)?`${s.name}${s.hua?`（${s.hua}）`:''}`:'').join(' · '):''}</p></article>;
      })}</div>}
      <details><summary>{t('calculation')}</summary><pre>{pretty(chart.calculation)}</pre></details>
      <details><summary>{t('structure')}</summary><pre>{pretty(c)}</pre></details>
    </div>
    {reading&&reading.status!=='completed'&&<p role="status" className="notice">{t('partial')} {t(errorKey(reading.error?.code))}</p>}
    {showReading&&reading?.interpretation&&<ReadingContent reading={reading.interpretation} t={t}/>}
    {analysis&&<details><summary>{t('evidence')}（{analysis.evidence.length}）</summary>{analysis.evidence.map(e=><details key={e.id}><summary>{e.title} · {t(errorKey(e.kind))}</summary><small>{e.id}</small><pre>{pretty(e.data)}</pre><p>{e.sources.join(' · ')}</p></details>)}<ul>{analysis.limitations.map((l,i)=><li key={i}>{l}</li>)}</ul></details>}
    <details><summary>{t('raw')}</summary><pre>{pretty(report)}</pre></details>
  </section>;
}

export function ReadingContent({reading,t}:{reading:Reading;t:Translate}):React.JSX.Element {
  return <article className="reading">
      <p>{reading.summary.text}</p><small>{t('references')}：{reading.summary.evidence_ids.join(' · ')}</small>
      {reading.sections.map((s,i)=><section key={i}><h3>{s.title}</h3><p>{s.text}</p><small>{t('references')}：{s.evidence_ids.join(' · ')}</small></section>)}
      <h3>{t('reflections')}</h3><ul>{reading.reflection_questions.map((q,i)=><li key={i}>{q}</li>)}</ul>
      <h3>{t('limitations')}</h3><ul>{reading.limitations.map((q,i)=><li key={i}>{q}</li>)}</ul>
    </article>;
}

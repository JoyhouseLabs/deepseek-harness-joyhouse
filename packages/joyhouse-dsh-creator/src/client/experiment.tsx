import { emptyExperiment, experimentFields, experimentGaps, type Experiment } from '../experiment.ts';
import type { Translate } from './locales.ts';
export function ExperimentEditor({value,onChange,t,disabled}:{value:Experiment|undefined;onChange:(value:Experiment)=>void;t:Translate;disabled:boolean}) {
    const v=value??emptyExperiment();
    return <section className="experiment-record"><h3>{t('experimentRecord')}</h3><p className="muted">{t('experimentHelp')}</p><fieldset disabled={disabled}>
        <label className="field">{t('experimentStatus')}<select value={v.status} onChange={e=>onChange({...v,status:e.target.value as Experiment['status']})}>{(['planned','recorded','verified'] as const).map(status=><option key={status} value={status}>{t(status==='planned'?'seriesDemoPlanned':status==='recorded'?'seriesDemoRecorded':'seriesDemoVerified')}</option>)}</select></label>
        <div className="experiment-fields">{experimentFields.slice(0,6).map(key=><label className="field" key={key}>{t(`exp_${key}`)}<textarea maxLength={4000} value={v[key]} onChange={e=>onChange({...v,[key]:e.target.value})}/></label>)}</div>
        <h4>{t('experimentRounds')}</h4>{v.rounds.map((round,i)=><details key={i}><summary>{t('experimentRound')} {i+1} · {round.input.trim()&&round.output.trim()?t('recorded'):t('pendingRecord')}</summary>{(['input','output','judgment','nextQuestion'] as const).map(key=><label className="field" key={key}>{t(`round_${key}`)}<textarea maxLength={key==='input'||key==='output'?6000:2000} value={round[key]} onChange={e=>onChange({...v,rounds:v.rounds.map((r,n)=>n===i?{...r,[key]:e.target.value}:r)})}/></label>)}</details>)}
        {experimentFields.slice(6).map(key=><label className="field" key={key}>{t(`exp_${key}`)}<textarea maxLength={4000} value={v[key]} onChange={e=>onChange({...v,[key]:e.target.value})}/></label>)}
        <p role="status">{experimentGaps(v).map(key=>t(key as Parameters<Translate>[0])).join(' · ')||t('experimentReady')}</p>
    </fieldset></section>;
}

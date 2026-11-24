import { useId } from 'react';
import type { BirthForm, BirthIssues, BirthField } from './birth-form.ts';
import { CITY_ZONES, type BirthInput } from '../contracts.ts';
import type { Key, Translate } from './locales.ts';

export const CITY_LABELS:Record<BirthInput['timezone'],Key>={
  'Asia/Shanghai':'cityBeijing','Asia/Tokyo':'cityTokyo','Europe/Paris':'cityParis','Europe/London':'cityLondon',
  'Asia/Hong_Kong':'cityHongKong','Asia/Taipei':'cityTaipei','Asia/Singapore':'citySingapore','Asia/Seoul':'citySeoul',
  'America/New_York':'cityNewYork','America/Los_Angeles':'cityLosAngeles','Australia/Sydney':'citySydney',
  'Pacific/Auckland':'cityAuckland','Asia/Dubai':'cityDubai','Asia/Kolkata':'cityKolkata',
};
export function BirthFields({value,onChange,ambiguous,t,errors={}}:{value:BirthForm;onChange:(next:BirthForm)=>void;ambiguous:boolean;t:Translate;errors?:BirthIssues}):React.JSX.Element {
  const id=useId();
  function change(patch:Partial<BirthForm>):void {onChange({...value,occurrence:'',...patch})}
  const attrs=(field:BirthField)=>({'data-field':field==='solar'?'solar-date':(['year','month','day'].includes(field)?`lunar-${field}`:`birth-${field}`),'aria-invalid':!!errors[field],'aria-describedby':errors[field]?`${id}-${field}`:undefined});
  const error=(field:BirthField)=>errors[field]?<small id={`${id}-${field}`} className="field-error">{t(errors[field]!)}</small>:null;
  return <>
    <label>{t('calendar')}<select data-field="calendar" value={value.calendar} onChange={e=>change({calendar:e.target.value as BirthForm['calendar']})}>
      <option value="solar">{t('solar')}</option><option value="lunar">{t('lunar')}</option>
    </select></label>
    {value.calendar==='solar'?<label>{t('solarDate')}<input {...attrs('solar')} type="date" value={value.solar} onChange={e=>change({solar:e.target.value})}/>{error('solar')}</label>:<>
      <div className="birth-date"><label>{t('lunarYear')}<input {...attrs('year')} type="number" inputMode="numeric" min={1899} max={2100} value={value.year} placeholder="1996" onChange={e=>change({year:e.target.value})}/>{error('year')}</label>
      <label>{t('lunarMonth')}<select {...attrs('month')} value={value.month} onChange={e=>change({month:e.target.value})}><option value="">{t('choose')}</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{t('lunarMonths').split('|')[i]}</option>)}</select>{error('month')}</label>
      <label>{t('lunarDay')}<select {...attrs('day')} value={value.day} onChange={e=>change({day:e.target.value})}><option value="">{t('choose')}</option>{Array.from({length:30},(_,i)=><option key={i} value={i+1}>{t('lunarDays').split('|')[i]}</option>)}</select>{error('day')}</label></div>
      <label className="leap-check"><input data-field="leap-month" type="checkbox" checked={value.leap} onChange={e=>change({leap:e.target.checked})}/>{t('isLeapMonth')}</label>
      <p className="muted field-hint">{t('lunarBasis')}</p>
    </>}
    <fieldset className="birth-clock"><legend>{t('birthClock')}</legend><div className="birth-date">
      {(['hour','minute','second'] as const).map(field=><label key={field}>{t(field==='hour'?'birthHour':field==='minute'?'birthMinute':'birthSecond')}<select {...attrs(field)} value={value[field]} onChange={e=>change({[field]:e.target.value})}>{field!=='second'&&<option value="">{t('choose')}</option>}{Array.from({length:field==='hour'?24:60},(_,i)=><option key={i} value={i}>{String(i).padStart(2,'0')}</option>)}</select>{error(field)}</label>)}
    </div></fieldset><p className="muted field-hint">{t('secondsDefault')}</p>
    <label>{t('cityTimezone')}<select data-field="timezone" value={value.timezone} onChange={e=>change({timezone:e.target.value as BirthForm['timezone']})}>{CITY_ZONES.map(zone=><option key={zone} value={zone}>{t(CITY_LABELS[zone])}</option>)}</select></label>
    <p className="muted field-hint">{t('cityHint')}</p>
    {(ambiguous||value.occurrence)&&<label>{t('timeOccurrence')}<select data-field="occurrence" value={value.occurrence} onChange={e=>change({occurrence:e.target.value as BirthForm['occurrence']})}><option value="">{t('choose')}</option><option value="earlier">{t('earlierTime')}</option><option value="later">{t('laterTime')}</option></select></label>}
  </>;
}

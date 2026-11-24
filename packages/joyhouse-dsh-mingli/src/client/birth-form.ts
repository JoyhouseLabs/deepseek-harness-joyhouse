import { validateBirthInput, type BirthInput } from '../contracts.ts';
import type { Key } from './locales.ts';

export interface BirthForm {
  calendar:'solar'|'lunar'; solar:string; year:string; month:string; day:string;
  hour:string; minute:string; second:string;
  leap:boolean; timezone:BirthInput['timezone']; occurrence:''|'earlier'|'later';
}
export type BirthField='solar'|'year'|'month'|'day'|'hour'|'minute'|'second'|'gender';
export type BirthIssues=Partial<Record<BirthField,Key>>;
export const EMPTY_BIRTH:BirthForm={calendar:'solar',solar:'',year:'',month:'',day:'',hour:'',minute:'',second:'0',leap:false,timezone:'Asia/Shanghai',occurrence:''};
const integerIn=(value:string,min:number,max:number)=>/^\d+$/.test(value)&&Number(value)>=min&&Number(value)<=max;
export function birthIssues(form:BirthForm):BirthIssues {
  const errors:BirthIssues={};
  if(form.calendar==='solar'){
    const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(form.solar);
    if(!match)errors.solar='birthDateRequired';
    else{
      const [year,month,day]=match.slice(1).map(Number),date=new Date(Date.UTC(year!,month!-1,day));
      if(year!<1899||year!>2100||date.getUTCFullYear()!==year||date.getUTCMonth()+1!==month||date.getUTCDate()!==day)errors.solar='invalid_solar_date';
    }
  }else{
    if(!integerIn(form.year,1899,2100))errors.year='birthYearRequired';
    if(!integerIn(form.month,1,12))errors.month='birthMonthRequired';
    if(!integerIn(form.day,1,30))errors.day='birthDayRequired';
  }
  if(!integerIn(form.hour,0,23))errors.hour='birthHourRequired';
  if(!integerIn(form.minute,0,59))errors.minute='birthMinuteRequired';
  if(!integerIn(form.second,0,59))errors.second='birthSecondRequired';
  return errors;
}
export function birthFromForm(form:BirthForm):BirthInput {
  if(Object.keys(birthIssues(form)).length)throw new Error('INVALID_INPUT');
  const [year,month,day]=form.calendar==='solar'?form.solar.split('-').map(Number):[Number(form.year),Number(form.month),Number(form.day)];
  const result={calendar:form.calendar,year:year!,month:month!,day:day!,hour:Number(form.hour),minute:Number(form.minute),second:Number(form.second),leap_month:form.calendar==='lunar'&&form.leap,timezone:form.timezone,...form.occurrence?{occurrence:form.occurrence}:{}};
  validateBirthInput(result);return result;
}

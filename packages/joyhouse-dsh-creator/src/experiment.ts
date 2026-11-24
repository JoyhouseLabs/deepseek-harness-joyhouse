import { object, text, fail } from './contracts.ts';
export interface ExperimentRound { input:string;output:string;judgment:string;nextQuestion:string }
export interface Experiment {
    status:'planned'|'recorded'|'verified';
    optionA:string;optionB:string;initialChoice:string;expectations:string;facts:string;unknowns:string;
    rounds:ExperimentRound[];result:string;failures:string;limits:string;reusable:string;
}
export const experimentFields=['optionA','optionB','initialChoice','expectations','facts','unknowns','result','failures','limits','reusable'] as const;
export function emptyExperiment():Experiment {return {status:'planned',optionA:'',optionB:'',initialChoice:'',expectations:'',facts:'',unknowns:'',rounds:Array.from({length:3},()=>({input:'',output:'',judgment:'',nextQuestion:''})),result:'',failures:'',limits:'',reusable:''};}
export function experiment(value:unknown):Experiment {
    const v=object(value);if(!['planned','recorded','verified'].includes(v.status as string)||!Array.isArray(v.rounds)||v.rounds.length!==3)fail('INVALID_EXPERIMENT');
    const result=emptyExperiment();result.status=v.status as Experiment['status'];
    for(const key of experimentFields)result[key]=text(v[key],4000);
    result.rounds=v.rounds.map(raw=>{const r=object(raw);return {input:text(r.input,6000),output:text(r.output,6000),judgment:text(r.judgment,2000),nextQuestion:text(r.nextQuestion,2000)};});
    if(JSON.stringify(result).length>36000)fail('INPUT_LIMIT');return result;
}
export function experimentGaps(value:Experiment|undefined):string[] {
    if(!value)return ['experimentMissing'];
    const gaps:string[]=[];
    if(!value.optionA.trim()||!value.optionB.trim())gaps.push('experimentOptionsMissing');
    if(!value.facts.trim()||!value.expectations.trim())gaps.push('experimentListsMissing');
    if(value.rounds.some(r=>!r.input.trim()||!r.output.trim()||!r.judgment.trim()))gaps.push('experimentRoundsMissing');
    if(!value.result.trim()||!value.failures.trim())gaps.push('experimentResultMissing');
    if(value.status!=='verified')gaps.push('experimentUnverified');
    return gaps;
}

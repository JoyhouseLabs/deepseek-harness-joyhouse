import type { Context } from '@deepseek-ai/cordis';
import { defineTool } from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-user-approval';
import { input, MingliError } from './contracts.ts';
import type { MingliService } from './service.ts';
export function registerTools(ctx:Context, service:MingliService):void {
  for(const name of ['bazi_chart','ziwei_chart','mingli_analysis','mingli_interpretation'] as const) {
    ctx.tools.register(defineTool({name,
      description:name==='mingli_interpretation'?'Generate a DeepSeek interpretation of a server-calculated Bazi or Ziwei chart. Requires user approval; may incur model charges. Never infer missing birth data.':'Calculate a traditional Bazi or Ziwei chart or rule analysis without calling DeepSeek. Use confirmed birth data with an explicit timezone; never invent a birth time or gender. Results are traditional rules, not scientific predictions.',
      parameters:{
        kind:{type:'string',required:true,enum:['bazi','ziwei'],description:'Chart tradition. Must match the named chart tool.'},
        birth_time:{type:'string',required:true,description:'Confirmed ISO 8601 birth time including T and explicit timezone offset.'},
        late_zi:{type:'string',required:true,enum:['next_day','same_day'],description:'23:00 day-change convention.'},
        gender:{type:'integer',enum:[0,1],description:'Required for Ziwei only: 0 male, 1 female. Never infer.'},
        question:{type:'string',description:'Optional question for interpretation, at most 1500 characters.'},
        language:{type:'string',enum:['zh-CN','en'],description:'Interpretation language.'},
      },
      output:{schema:{type:'object',additionalProperties:false,properties:{json:{type:'string',required:true}}},render:(_args,value)=>[{type:'text',text:value.json}]},
      async execute(args,exec){
        const {question,language,...chart}=args;
        const payload=input({chart,...question!==undefined?{question}:{},...language!==undefined?{language}:{}});
        if(name==='mingli_interpretation') {
          if(!exec.agent)throw new MingliError('CONSENT_REQUIRED');
          const outcome=await ctx.approval.request({agent:exec.agent,toolName:name,callId:exec.callId,signal:exec.signal,
            reason:'Send this chart’s calculated evidence and question to DeepSeek for interpretation. Model charges may apply.',
            displayReason:{en:'Send this chart’s evidence and question to DeepSeek? Model charges may apply.',zh:'将本次命盘依据和问题发送给 DeepSeek 解读？可能产生模型费用。'}});
          if(outcome!=='allowed-once')throw new MingliError('CONSENT_REQUIRED');
          payload.consent=true;
        }
        return {json:JSON.stringify(await service.call(name,payload,exec.signal))};
      },
      presentCall:args=>({card:'generic',title:name,kind:'other',rawInput:args}),
    }));
  }
}

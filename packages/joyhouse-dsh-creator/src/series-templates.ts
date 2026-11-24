import { emptyExperiment } from './experiment.ts';
import type { SeriesPlan, Episode } from './series.ts';
// Editorial starting points supplied by the user, not verified research or completed experiments.
export function decisionSeriesTemplate():SeriesPlan {
    const items=[
        ['个人决策实验：期望清单与事实清单','面对一个真实难决定，分开期望和事实后，判断发生了什么变化？','用真实问题、三轮提问、结果和翻车点呈现实验；结论以实际记录为准。'],
        ['填志愿／选专业','家庭资源有限时，怎样分开“听起来体面”和“现实中适合”？','把兴趣、成本、能力与可核实的路径摆在一起比较。'],
        ['婚姻／长期关系','怎样分开维持关系的理由和实际匹配情况？','AI 可以帮你整理观察，不能替你选择伴侣。'],
        ['职业转折','如果继续现在的选择，三年后可能怎样？','用有条件的情景比较看清积累与安逸的取舍，不把推演当预测。'],
        ['家庭边界','传统期待与自身利益冲突时，哪些代价被忽略了？','让时间、金钱和情绪成本可见，承认无法量化的部分。'],
        ['工具篇：一次决策推演','如何输入事实、列出不确定性，再形成自己的判断？','展示实际操作和局限，软件承担整理过程，不代替判断。'],
        ['收束：AI 是杠杆，不是答案','怎样把辅助分析内化为自己的判断能力？','记录依据、检验结果、修正判断，逐渐减少对工具的依赖。'],
    ];
    const episodes:Episode[]=items.map(([title,question,judgment],i)=>({id:`episode-${i+1}`,title:title!,question:question!,judgment:judgment!,evidence:'',gaps:'补充真实案例和可核实资料；区分个人判断、事实与待验证假设。',demo:i===5?'录制真实决策辅助工具片段：输入事实 → 标记未知 → 比较情景 → 人工形成判断。不得预设尚未实现的功能。':'',demoStatus:'planned',referenceIds:[],...(i===0?{experiment:emptyExperiment()}:{} )}));
    return {title:'AI 辅助决策：从期望回到事实',premise:'把人生重大问题从基于期望的判断，带回事实、证据与明确的不确定性。每集解决一个具体场景。',coverLabel:'Joy House · 决策实验',seasons:[{id:'season-1',title:'第一季：看清选择',episodes}]};
}

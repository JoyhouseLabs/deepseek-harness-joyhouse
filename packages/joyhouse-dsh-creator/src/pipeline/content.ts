import { fail, object, text } from '../contracts.ts';

export const STAGES = ['brief', 'creative', 'script', 'storyboard', 'visuals', 'motion', 'edit', 'post', 'final'] as const;
export type Stage = (typeof STAGES)[number];
/** Stages the director can produce from text in this phase; later stages are listed but not automated yet. */
export const TEXT_STAGES = ['creative', 'script', 'storyboard'] as const;
export type TextStage = (typeof TEXT_STAGES)[number];
export type Mode = 'custom' | 'standard';
export const BEATS = ['hook', 'problem', 'solution', 'proof', 'cta'] as const;
export type BeatKind = (typeof BEATS)[number];

/** What the user can vouch for. Models may only use these selling points and facts. */
export interface Brief {
    title: string; product: string; sellingPoints: string; audience: string; goal: string; platform: string;
    durationSeconds: number; aspectRatio: '9:16' | '16:9' | '1:1'; callToAction: string; facts: string; forbidden: string; tone: string;
}
export interface BriefRevision extends Brief { id: string; created: string }
export interface Direction { id: string; title: string; angle: string; message: string; hook: string; mood: string; structure: string; subject: string; style: string; avoid: string }
export interface CreativeRevision { id: string; jobId: string; briefId: string; created: string; directions: Direction[]; recommended: number }
export interface Beat { id: string; beat: BeatKind; narration: string; onScreen: string; visual: string; seconds: number }
export interface ScriptRevision { id: string; jobId: string; creativeId: string; directionId: string; created: string; titleOptions: string[]; beats: Beat[] }
/** Transient state only; a stage is otherwise done or idle by what has been adopted. */
export interface StageState { status: '' | 'running' | 'candidate' | 'attention'; note: string; jobId: string; attempts: number; at: string }
/** `auto` is set only for a standard-video run: it adopts each stage. Any other run stops at the candidate. */
export interface PipelineRun { id: string; through: TextStage; auto: boolean; status: 'running' | 'done' | 'stopped' | 'attention'; started: string; finished: string | null; provider: string; model: string; note: string }
export interface PipelineState {
    schema: 1; id: string; identityId: string; mode: Mode; created: string;
    briefs: BriefRevision[]; creatives: CreativeRevision[]; scripts: ScriptRevision[];
    adopted: { briefId: string | null; creativeId: string | null; directionId: string | null; scriptId: string | null };
    stages: Record<Stage, StageState>; runs: PipelineRun[]; run: string | null;
}
/** Frozen into the job prompt so the output can be checked against exactly what was sent. */
export interface PipelineInput { stage: TextStage; brief: Brief; direction: Direction | null }
export interface StageView { stage: Stage; status: 'done' | 'idle' | 'running' | 'candidate' | 'attention' | 'later'; note: string; jobId: string; attempts: number }
export interface PipelineJobView { id: string; kind: string; status: string; error: string; created: string; adopted: boolean }
export interface PipelineView extends Omit<PipelineState, 'stages'> { stages: StageView[]; next: TextStage | null; jobs: PipelineJobView[] }

export function readMode(value: unknown): Mode {
    if (value !== 'custom' && value !== 'standard') fail('INVALID_INPUT');
    return value;
}
export function readBrief(value: unknown): Brief {
    const v = object(value), durationSeconds = v.durationSeconds;
    if (!Number.isInteger(durationSeconds) || Number(durationSeconds) < 10 || Number(durationSeconds) > 180 || !['9:16', '16:9', '1:1'].includes(v.aspectRatio as string)) fail('INVALID_INPUT');
    return {
        title: text(v.title, 120, true), product: text(v.product, 500, true), sellingPoints: text(v.sellingPoints, 2000, true), audience: text(v.audience, 1000),
        goal: text(v.goal, 1000), platform: text(v.platform, 80), durationSeconds: durationSeconds as number, aspectRatio: v.aspectRatio as Brief['aspectRatio'],
        callToAction: text(v.callToAction, 500), facts: text(v.facts, 4000), forbidden: text(v.forbidden, 2000), tone: text(v.tone, 500),
    };
}

function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function parse(raw: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(raw.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/, '$1'));
        if (!record(value)) fail('PIPELINE_OUTPUT_INVALID');
        return value;
    }
    catch { return fail('PIPELINE_OUTPUT_INVALID'); }
}
function field(value: Record<string, unknown>, key: string, max: number, required = true): string {
    const content = value[key];
    if (typeof content !== 'string' || content.length > max || (required && !content.trim())) fail('PIPELINE_OUTPUT_INVALID');
    return content.trim();
}

/** The structure is the contract: anything that does not parse is rejected, never repaired. */
export function readCreative(raw: string): { directions: Direction[]; recommended: number } {
    const value = parse(raw), list = value.directions;
    if (!Array.isArray(list) || list.length < 2 || list.length > 4) fail('PIPELINE_OUTPUT_INVALID');
    const directions = list.map(item => {
        if (!record(item)) fail('PIPELINE_OUTPUT_INVALID');
        const id = field(item, 'id', 40);
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) fail('PIPELINE_OUTPUT_INVALID');
        return { id, title: field(item, 'title', 80), angle: field(item, 'angle', 500), message: field(item, 'message', 500), hook: field(item, 'hook', 500), mood: field(item, 'mood', 300), structure: field(item, 'structure', 800), subject: field(item, 'subject', 1500), style: field(item, 'style', 800), avoid: field(item, 'avoid', 500, false) };
    });
    const recommended = value.recommended;
    if (new Set(directions.map(direction => direction.id)).size !== directions.length || !Number.isInteger(recommended) || Number(recommended) < 0 || Number(recommended) >= directions.length) fail('PIPELINE_OUTPUT_INVALID');
    return { directions, recommended: Number(recommended) };
}
export function readScript(raw: string, durationSeconds: number): { titleOptions: string[]; beats: Beat[] } {
    const value = parse(raw), titles = value.titleOptions, list = value.beats;
    if (!Array.isArray(titles) || titles.length < 2 || titles.length > 5 || !titles.every(title => typeof title === 'string' && title.trim().length > 0 && title.length <= 80)) fail('PIPELINE_OUTPUT_INVALID');
    if (!Array.isArray(list) || list.length < 3 || list.length > 12) fail('PIPELINE_OUTPUT_INVALID');
    let previous = -1;
    const beats = list.map((item, index) => {
        if (!record(item)) fail('PIPELINE_OUTPUT_INVALID');
        const position = BEATS.indexOf(item.beat as BeatKind), seconds = item.seconds, narration = field(item, 'narration', 600);
        if (position < previous || !Number.isInteger(seconds) || Number(seconds) < 1 || Number(seconds) > 30 || narration.length > Number(seconds) * 8 + 20) fail('PIPELINE_OUTPUT_INVALID');
        previous = position;
        return { id: `b${index + 1}`, beat: item.beat as BeatKind, narration, onScreen: field(item, 'onScreen', 80, false), visual: field(item, 'visual', 500), seconds: Number(seconds) };
    });
    const total = beats.reduce((sum, beat) => sum + beat.seconds, 0);
    if (beats[0]!.beat !== 'hook' || beats.at(-1)!.beat !== 'cta' || total < durationSeconds * 0.7 || total > durationSeconds * 1.3) fail('PIPELINE_OUTPUT_INVALID');
    return { titleOptions: titles.map(title => (title as string).trim()), beats };
}

export function creativeTask(brief: Brief): string {
    return `你是宣传视频的创意策划。根据简报提出 3 个彼此不同的创意方向。只输出一个 JSON 对象，不输出 Markdown 正文或其他文字。结构：{"directions":[{"id":"a","title":"方向名称","angle":"切入角度","message":"核心信息，一句话","hook":"前 3 秒如何抓住观众","mood":"情绪基调","structure":"叙事结构，按顺序说明各段落","subject":"主体设定卡：产品外观、人物外观、配色、光线、镜头质感，写成可以直接放进画面提示词的描述","style":"视觉基调","avoid":"需要避免的画面或表达"}],"recommended":0}。
要求：id 依次用 a、b、c；卖点、功效、数据只能来自简报的卖点与事实，没有依据的不得编造；遵守简报的禁用项；没有可核实依据时不使用“最”“第一”“国家级”等绝对化用语；方向要适合在 ${brief.platform || '目标平台'} 以 ${brief.aspectRatio} 画幅投放、成片约 ${brief.durationSeconds} 秒；recommended 是推荐方向的序号，从 0 开始。用简报使用的语言输出。`;
}
export function scriptTask(brief: Brief): string {
    return `你是宣传视频的编剧。把选定的创意方向写成可以逐句配音、逐镜生成的剧本。只输出一个 JSON 对象，不输出 Markdown 正文或其他文字。结构：{"titleOptions":["标题候选 1","标题候选 2","标题候选 3"],"beats":[{"beat":"hook","narration":"口播","onScreen":"屏幕文字","visual":"画面描述","seconds":5}]}。
要求：段落类型 beat 依次取 hook（开场钩子）、problem（痛点，可省略）、solution（方案）、proof（证明）、cta（行动号召）；第一个必须是 hook，最后一个必须是 cta，顺序不得倒置，共 3 到 10 段。seconds 是 1 到 30 的整数，合计约 ${brief.durationSeconds} 秒（上下不超过两成）。口播按每秒约 4 个字估算，只写需要说出来的话；屏幕文字不超过 20 个字，可以留空。卖点、功效、数据只能来自简报的卖点与事实，不得编造；遵守简报的禁用项；结尾落实简报中的行动号召。用简报使用的语言输出。`;
}
export function storyboardTask(brief: Brief): string {
    return `把已保存的剧本整理成 AI 视频分镜，或按本次反馈修改已有分镜。只输出一个 JSON 对象，不输出 Markdown 正文。结构：{"aspectRatio":"${brief.aspectRatio}","fps":30,"style":"documentary","continuity":"主体设定卡与全片连续性要求","musicDirection":"配乐方向（不声称已制作音乐）","shots":[{"id":"shot-1","title":"镜头标题","durationSeconds":5,"narration":"口播","visual":"画面设计","subtitle":"字幕","prompt":"主体、动作、环境、景别、运镜、光线；不在画面中生成字幕","sourceIds":[]}]}。
每个剧本段落拆成 1 到 3 个镜头，镜头时长之和约 ${brief.durationSeconds} 秒，全片不超过 30 镜、每镜 1 到 60 秒。每个镜头的 prompt 都要带上主体设定卡里对产品或人物的描述，保证跨镜头一致；每镜一个主要动作；字幕交给后期，不在画面中生成文字。style 可选 news-explainer/talking-head/documentary/animation/custom，按创意方向的视觉基调选择。sourceIds 只可用本项目参考资料 id，没有就留空。不得生成虚假实测、采访或用户肖像事实；这里只生成制作计划，不能声称已有图片、音频或视频。`;
}

const BEAT_LABEL: Record<BeatKind, string> = { hook: '开场钩子', problem: '痛点', solution: '方案', proof: '证明', cta: '行动号召' };
export function planFor(brief: Brief, direction: Direction): { research: string; outline: string } {
    return {
        research: [`产品或服务：${brief.product}`, `卖点：${brief.sellingPoints}`, `事实与证据：${brief.facts || '简报未提供，不得补造。'}`, `禁用项与合规要求：${brief.forbidden || '无'}`].join('\n\n'),
        outline: [`创意方向：${direction.title}`, `切入角度：${direction.angle}`, `核心信息：${direction.message}`, `开场钩子：${direction.hook}`, `情绪基调：${direction.mood}`, `叙事结构：${direction.structure}`, `主体设定卡：${direction.subject}`, `视觉基调：${direction.style}`, `需要避免：${direction.avoid || '无'}`, `目标：约 ${brief.durationSeconds} 秒，${brief.aspectRatio} 画幅，${brief.platform || '目标平台'}；行动号召：${brief.callToAction || '未指定'}`].join('\n\n'),
    };
}
export function scriptMarkdown(script: ScriptRevision): string {
    return [script.titleOptions.map((title, index) => `${index + 1}. ${title}`).join('\n'), '', ...script.beats.flatMap(beat => [`## ${BEAT_LABEL[beat.beat]}（${beat.seconds} 秒）`, `口播：${beat.narration}`, ...(beat.onScreen ? [`屏幕文字：${beat.onScreen}`] : []), `画面：${beat.visual}`, ''])].join('\n');
}

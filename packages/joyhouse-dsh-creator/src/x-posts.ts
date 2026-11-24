import twitterText from 'twitter-text';
import { fail, isXFormat } from './contracts.ts';
import type { Project } from './contracts.ts';

// Pin the official v3 weighting configuration: NFC, CJK/emoji weights, URL length.
export function xCount(body: string): { weightedLength: number; valid: boolean } {
    const result = twitterText.parseTweet(body.normalize('NFC'));
    return { weightedLength: result.weightedLength, valid: !!body.trim() && result.valid };
}
export const X_TEMPLATES = {
    'news-v1': 'AI 新闻简报：开头交代事件，随后关键事实、影响与尚未确认的部分。',
    'analysis-v1': '科技趋势分析：开头提出核心判断，接着证据、影响、反例或局限，最后给出有依据的结论。',
    'highlights-v1': '长视频精华：提炼已保存视频稿的关键观点；每条可独立理解，保留限定条件，不虚构视频网址。',
} as const;
export type XTemplate = keyof typeof X_TEMPLATES;
export function xReady(p: Project): boolean {
    const l = p.layouts?.at(-1);
    return isXFormat(p.format) && !!l && l.draftId === p.revisions.at(-1)?.id && l.planId === p.plans?.at(-1)?.id && l.pages.length > 0 && l.pages.length <= (p.format === 'x-post' ? 1 : 20) && l.pages.every(page => xCount(page.body).valid);
}
export function xTask(p: Project): string {
    return `把已保存素材稿改写成 X ${p.format === 'x-post' ? '单条推文，必须只有 1 条' : '推文串，1–20 条，按阅读顺序组织'}。每条按 twitter-text v3 加权最多 280：中文通常计 2，emoji 序列计 2，链接计 23；保留必要来源链接且计入正文。不要自动追加编号、标签或标题。${X_TEMPLATES[p.layouts?.at(-1)?.xTemplate ?? 'news-v1']} 只输出 JSON {"theme":"editorial","pages":[{"id":"post-1","title":"内部备注","body":"实际发布正文","imagePrompt":"可选配图提示词","sourceIds":[]}]}。每个 id 唯一，修改时保留原 id；title 只作编辑备注，不作为正文。sourceIds 仅可引用本项目资料。不要虚构新闻或数据，区分事实与观点。可以将超长原稿拆成连贯串文（单条模式则压缩），不丢失关键限定。`;
}
export function xPackage(p: Project) {
    if (!xReady(p)) fail('X_POSTS_INVALID');
    const l = p.layouts!.at(-1)!;
    return { schema: 'joyhouse.x-posts.v1', status: 'local-export-not-published', format: p.format, title: p.title,
        projectId: p.id, draftId: l.draftId, planId: l.planId, layoutId: l.id, template: l.xTemplate ?? 'news-v1',
        derivedFrom: p.derivedFrom ?? null,
        posts: l.pages.map((page, index) => ({ id: page.id, position: index + 1, text: page.body, weightedLength: xCount(page.body).weightedLength, sourceIds: page.sourceIds })),
        sources: p.references.map(r => ({ id: r.id, title: r.title, url: r.url })) };
}

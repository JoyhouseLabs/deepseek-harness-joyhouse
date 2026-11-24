import { isVideoFormat, isXFormat } from './contracts.ts';
import { fail, object, text, ids } from './contracts.ts';
import type { Project } from './contracts.ts';
import { X_TEMPLATES, type XTemplate } from './x-posts.ts';
export interface LayoutPage {
    id: string;
    title: string;
    body: string;
    imagePrompt: string;
    sourceIds: string[];
}
export interface Layout {
    theme: 'editorial' | 'dark' | 'warm';
    xTemplate?: XTemplate;
    pages: LayoutPage[];
}
export interface LayoutRevision extends Layout {
    id: string;
    draftId: string;
    planId: string;
    created: string;
    origin: 'manual' | 'model';
    jobId: string | null;
}
export function layout(value: unknown, p: Project): Layout {
    if (isVideoFormat(p.format))
        fail('INVALID_LAYOUT');
    const v = object(value);
    if (!['editorial', 'dark', 'warm'].includes(v.theme as string) || !Array.isArray(v.pages) || !v.pages.length || v.pages.length > 20)
        fail('INVALID_LAYOUT');
    if (p.format === 'x-post' && v.pages.length !== 1) fail('INVALID_LAYOUT');
    if (v.xTemplate !== undefined && (!isXFormat(p.format) || typeof v.xTemplate !== 'string' || !Object.hasOwn(X_TEMPLATES, v.xTemplate))) fail('INVALID_LAYOUT');
    const pages = v.pages.map(raw => {
        const page = object(raw), id = text(page.id, 80, true), sourceIds = ids(page.sourceIds);
        if (['__proto__', 'prototype', 'constructor'].includes(id) || !/^[a-zA-Z0-9_-]+$/.test(id) || sourceIds.some(id => !p.references.some(r => r.id === id)))
            fail('INVALID_LAYOUT');
        return { id, title: text(page.title, 120, true), body: text(page.body, p.format === 'article' ? 8000 : isXFormat(p.format) ? 5000 : 500, true), imagePrompt: text(page.imagePrompt, 3000), sourceIds };
    });
    if (new Set(pages.map(p => p.id)).size !== pages.length || JSON.stringify(pages).length > 60000)
        fail('INVALID_LAYOUT');
    return { theme: v.theme as Layout['theme'], pages, ...(isXFormat(p.format) ? { xTemplate: (v.xTemplate ?? p.layouts?.at(-1)?.xTemplate ?? 'news-v1') as XTemplate } : {}) };
}
export function parseLayout(value: string, p: Project): Layout { try {
    return layout(JSON.parse(value.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/, '$1')), p);
}
catch {
    return fail('INVALID_LAYOUT');
} }
export function layoutCurrent(p: Project): boolean { const l = p.layouts?.at(-1); return !!l && l.draftId === p.revisions.at(-1)?.id && l.planId === p.plans?.at(-1)?.id; }
export const LAYOUT_TASK = `将已保存正文编排为图文卡片或公众号文章段落，修改时保留原页 id。只输出 JSON：{"theme":"editorial","pages":[{"id":"page-1","title":"小标题","body":"正文","imagePrompt":"配图提示词，留空表示无需配图","sourceIds":[]}]}。theme 可选 editorial/dark/warm，1–20 页，每页 id 用字母数字或连字符且唯一。小红书每页正文最多 500 字，公众号每段最多 8000 字；正文保持事实、观点及来源区别，不编造经历。第一页可作封面；sourceIds 仅可引用本项目参考 id。这里是编辑内容，不声称图片已生成。`;

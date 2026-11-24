import type { Storyboard, VideoStyle } from './contracts.ts';
import { fail } from './contracts.ts';
export interface VideoTemplateRef { id: string; version: number }
export interface VideoTemplate {
    id: string; version: number; name: 'templateNews' | 'templateTrend' | 'templateDemo';
    description: 'templateNewsHelp' | 'templateTrendHelp' | 'templateDemoHelp';
    style: VideoStyle; continuity: string; musicDirection: string;
    background: string; foreground: string; accent: string;
    captionBackground: string; captionForeground: string; captionSize: number; captionBottom: number;
    motion: 'none' | 'slow-zoom'; layout: 'bulletin' | 'analysis' | 'steps';
}
// Published versions are immutable. Add a new version when changing a preset.
export const VIDEO_TEMPLATES: readonly VideoTemplate[] = Object.freeze([
    Object.freeze({ id: 'professional-news', version: 1, name: 'templateNews', description: 'templateNewsHelp', style: 'news-explainer', continuity: '专业科技新闻：蓝灰底色、深蓝文字、蓝色重点；清晰的信息卡与简洁线条，每镜一个观点。画面稳定，保留底部字幕安全区；区分事实与评论，不虚构现场或实测。', musicDirection: '低音量、无歌词的简洁电子节拍，口播优先；需另行导入音乐。', background: '#edf3f9', foreground: '#172b44', accent: '#4275b9', captionBackground: '#172b44ee', captionForeground: '#ffffff', captionSize: 28, captionBottom: 30, motion: 'none', layout: 'bulletin' }),
    Object.freeze({ id: 'ai-deep-dive', version: 1, name: 'templateTrend', description: 'templateTrendHelp', style: 'documentary', continuity: 'AI 趋势深度解说：深海军蓝底色、青色重点、白色文字。用层级卡片、关系线与对比图解释因果；每镜一个论点，缓慢推进。保留底部字幕安全区，不编造数据或研究结论。', musicDirection: '低音量、无歌词的氛围电子音乐，避免强鼓点；需另行导入音乐。', background: '#101827', foreground: '#f0f6ff', accent: '#38d6cf', captionBackground: '#101827ee', captionForeground: '#d5fffc', captionSize: 30, captionBottom: 50, motion: 'slow-zoom', layout: 'analysis' }),
    Object.freeze({ id: 'product-walkthrough', version: 1, name: 'templateDemo', description: 'templateDemoHelp', style: 'animation', continuity: '产品演示图解：暖白底、深棕文字、橙色强调，使用步骤卡片、箭头与局部示意，每镜聚焦一个操作。界面示意不冒充真实截图；使用实录时保留真实产品内容。保留底部字幕安全区。', musicDirection: '轻快、低音量的无歌词节奏，步骤切换清晰；需另行导入音乐。', background: '#fff8ed', foreground: '#352717', accent: '#df7830', captionBackground: '#352717ee', captionForeground: '#fff8ed', captionSize: 28, captionBottom: 30, motion: 'none', layout: 'steps' }),
] satisfies VideoTemplate[]);
export function videoTemplate(ref: VideoTemplateRef | undefined): VideoTemplate | undefined {
    if (ref === undefined) return undefined;
    const found = ref && VIDEO_TEMPLATES.find(t => t.id === ref.id && t.version === ref.version);
    if (!found) fail('INVALID_VIDEO_TEMPLATE');
    return found;
}
export function applyVideoTemplate(board: Storyboard, template: VideoTemplate): Storyboard {
    return { ...board, template: { id: template.id, version: template.version }, style: template.style, continuity: template.continuity, musicDirection: template.musicDirection };
}

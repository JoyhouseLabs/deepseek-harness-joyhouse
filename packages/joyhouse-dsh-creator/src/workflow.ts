import { isVideoFormat, isXFormat } from './contracts.ts';
import type { Project } from './contracts.ts';

import { storyboardComplete } from './storyboard.ts';

import { layoutCurrent } from './layout.ts';
import { xReady } from './x-posts.ts';
export function reviewed(project: Project): boolean {
    if (isXFormat(project.format) && !xReady(project)) return false;
    const revisionId = project.revisions.at(-1)?.id;
    const planId = project.plans?.at(-1)?.id;
    if (isVideoFormat(project.format) && !storyboardComplete(project)) return false;
    if (project.layouts?.length && !layoutCurrent(project)) return false;
    return !!revisionId && !!planId && !!project.reviews?.some(r => r.revisionId === revisionId && r.planId === planId && (!project.layouts?.length || r.layoutId === project.layouts.at(-1)?.id) && (!isVideoFormat(project.format) || r.storyboardId === project.storyboards?.at(-1)?.id));
}

export function stage(project: Project): 'researchStage' | 'outlineStage' | 'draftStage' | 'storyboardStage' | 'xPostsStage' | 'reviewStage' | 'exportStage' {
    const plan = project.plans?.at(-1);
    if (!plan?.research) return 'researchStage';
    if (!plan.outline) return 'outlineStage';
    if (!project.revisions.length) return 'draftStage';
    if (isVideoFormat(project.format) && !storyboardComplete(project)) return 'storyboardStage';
    if (isXFormat(project.format) && !xReady(project)) return 'xPostsStage';
    return reviewed(project) ? 'exportStage' : 'reviewStage';
}

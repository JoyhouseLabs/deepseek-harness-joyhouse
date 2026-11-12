export interface ResearchPlan {
  title: string;
  projectId: string;
  objective: string;
  sources: string[];
  steps: string[];
  criteria: string[];
}
export interface ResearchTask {
  id: string;
  revision: number;
  phase: 'draft' | 'dispatching' | 'submitted';
  plan: ResearchPlan;
  updatedAt: string;
  destination: string | null;
}
export interface ConnectionInfo { configured: boolean; origin: string | null }
export interface RemoteTask {
  id: string;
  run: { id: string; status: string; progress: { summary: string } };
  artifacts: { id: string; name: string; content: unknown; content_sha256: string }[];
  reviews: { decision: string; note: string; artifacts: Record<string, string> }[];
}
export class WorkError extends Error {}
export function validatePlan(value: unknown): ResearchPlan {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WorkError('INVALID_PLAN');
  const p = value as Record<string, unknown>;
  const string = (k: string, max: number) => {
    const v = p[k];
    if (typeof v !== 'string' || !v.trim() || v.length > max) throw new WorkError('INVALID_PLAN');
    return v.trim();
  };
  const lines = (k: string, max: number) => {
    const v = p[k];
    if (!Array.isArray(v) || !v.length || v.length > max || v.some(x => typeof x !== 'string' || !x.trim() || x.length > 2000)) throw new WorkError('INVALID_PLAN');
    return v.map(x => (x as string).trim());
  };
  const result = { title: string('title', 160), projectId: string('projectId', 128), objective: string('objective', 12000), sources: lines('sources', 20), steps: lines('steps', 20), criteria: lines('criteria', 20) };
  if (!/^[A-Za-z0-9_-]+$/.test(result.projectId)) throw new WorkError('INVALID_PROJECT');
  for (const source of result.sources) {
    let url: URL;
    try { url = new URL(source) } catch { throw new WorkError('INVALID_SOURCE') }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new WorkError('INVALID_SOURCE');
  }
  return result;
}

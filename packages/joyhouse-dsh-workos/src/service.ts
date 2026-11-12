import { WorkError } from './contracts.ts';
import { DraftStore } from './store.ts';
import { EnterpriseConnection } from './cloud.ts';
export class WorkService {
  private store: DraftStore;
  private cloud: EnterpriseConnection;
  constructor(store: DraftStore, cloud: EnterpriseConnection) { this.store = store; this.cloud = cloud }
  async call(method: string, input: unknown): Promise<unknown> {
    const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    if (method === 'list') return { tasks: this.store.list(), connection: this.cloud.info() };
    if (method === 'session') return this.cloud.request('GET', '/v1/session');
    if (method === 'save') return this.store.save({ ...(typeof p.id === 'string' ? { id: p.id } : {}), ...(typeof p.revision === 'number' ? { revision: p.revision } : {}), plan: p.plan });
    if (typeof p.id !== 'string' || !/^[a-f0-9-]{36}$/.test(p.id)) throw new WorkError('TASK_NOT_FOUND');
    if (method === 'submit') {
      if (p.confirm !== true || typeof p.revision !== 'number') throw new WorkError('CONFIRM_REQUIRED');
      if (!this.cloud.info().configured) throw new WorkError('SERVER_NOT_CONNECTED');
      // Freeze before networking: a timeout must retain the same immutable request.
      const task = this.store.freeze(p.id, p.revision, await this.destination());
      const result = await this.cloud.request('POST', '/v1/research', { id: task.id, plan: task.plan });
      this.store.submitted(task.id);
      return result;
    }
    if (method === 'status') { await this.checkDestination(p.id); return this.cloud.request('GET', `/v1/research/${p.id}`) }
    if (method === 'review') {
      await this.checkDestination(p.id);
      if (!['accepted', 'changes_requested'].includes(String(p.decision)) || typeof p.note !== 'string' || !p.note.trim()) throw new WorkError('REVIEW_REQUIRED');
      return this.cloud.request('POST', `/v1/research/${p.id}/review`, { decision: p.decision, note: p.note, artifacts: p.artifacts });
    }
    throw new WorkError('UNKNOWN_METHOD');
  }
  private async destination(): Promise<string> {
    const session = await this.cloud.request('GET', '/v1/session') as { userId?: unknown };
    if (typeof session.userId !== 'string' || !session.userId) throw new WorkError('AUTH_EXPIRED');
    return JSON.stringify([this.cloud.info().origin, session.userId]);
  }
  private async checkDestination(id: string): Promise<void> {
    const task = this.store.get(id);
    if (task.destination !== await this.destination()) throw new WorkError('SERVER_CHANGED');
  }
}

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validatePlan, WorkError } from './contracts.ts';
import type { ResearchTask } from './contracts.ts';

/** Local user drafts, not a second Agent execution state machine. */
export class DraftStore {
  private db: DatabaseSync;
  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path); chmodSync(path, 0o600);
    this.db.exec('CREATE TABLE IF NOT EXISTS research_drafts (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, phase TEXT NOT NULL, plan TEXT NOT NULL, updated TEXT NOT NULL, destination TEXT)');
  }
  close() { this.db.close() }
  list(): ResearchTask[] { return this.db.prepare('SELECT * FROM research_drafts ORDER BY updated DESC').all().map(row => this.decode(row)) }
  get(id: string): ResearchTask {
    const row = this.db.prepare('SELECT * FROM research_drafts WHERE id=?').get(id);
    if (!row) throw new WorkError('TASK_NOT_FOUND');
    return this.decode(row);
  }
  save(input: { id?: string; revision?: number; plan: unknown }): ResearchTask {
    const plan = validatePlan(input.plan), now = new Date().toISOString();
    if (!input.id) {
      const id = randomUUID();
      this.db.prepare('INSERT INTO research_drafts VALUES (?,1,?,?,?,NULL)').run(id, 'draft', JSON.stringify(plan), now);
      return this.get(id);
    }
    const changed = this.db.prepare("UPDATE research_drafts SET plan=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND phase='draft'").run(JSON.stringify(plan), now, input.id, input.revision ?? -1);
    if (!changed.changes) throw new WorkError('DRAFT_CONFLICT');
    return this.get(input.id);
  }
  freeze(id: string, revision: number, destination: string): ResearchTask {
    const task = this.get(id);
    if (task.revision !== revision) throw new WorkError('DRAFT_CONFLICT');
    if (task.phase !== 'draft') {
      if (task.destination !== destination) throw new WorkError('SERVER_CHANGED');
      return task;
    }
    const changed = this.db.prepare("UPDATE research_drafts SET phase='dispatching',revision=revision+1,destination=? WHERE id=? AND revision=? AND phase='draft'").run(destination, id, revision);
    if (!changed.changes) throw new WorkError('DRAFT_CONFLICT');
    return this.get(id);
  }
  submitted(id: string): void { this.db.prepare("UPDATE research_drafts SET phase='submitted' WHERE id=? AND phase='dispatching'").run(id) }
  private decode(row: Record<string, unknown>): ResearchTask {
    return { id: String(row.id), revision: Number(row.revision), phase: row.phase as ResearchTask['phase'], plan: validatePlan(JSON.parse(String(row.plan))), updatedAt: String(row.updated), destination: row.destination ? String(row.destination) : null };
  }
}

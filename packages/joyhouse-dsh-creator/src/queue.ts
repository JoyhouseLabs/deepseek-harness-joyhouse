export interface QueueTask { id: string; run: (signal: AbortSignal) => Promise<void> }
interface Pending extends QueueTask { done: () => void }

/** Bounded in-memory scheduling. Persistence and restart recovery stay with the job store that enqueues work here. */
export class GenerationQueue {
    readonly limit: number;
    private readonly running = new Map<string, AbortController>();
    private waiting: Pending[] = [];
    private readonly settled = new Set<() => void>();
    private disposed = false;
    constructor(limit: number) { if (!Number.isInteger(limit) || limit < 1) throw new Error('QUEUE_LIMIT_INVALID'); this.limit = limit; }

    get size(): number { return this.running.size + this.waiting.length; }
    get active(): number { return this.running.size; }
    has(id: string): boolean { return this.running.has(id) || this.waiting.some(task => task.id === id); }

    /** Resolves when the task has finished, whether it ran immediately or after waiting. Never rejects. */
    add(task: QueueTask): Promise<void> {
        if (this.disposed) throw new Error('QUEUE_DISPOSED');
        if (this.has(task.id)) throw new Error('QUEUE_DUPLICATE');
        if (this.running.size < this.limit) return this.start(task);
        return new Promise(resolve => { this.waiting.push({ id: task.id, run: task.run, done: resolve }); });
    }

    /** A pending task is removed without running; a running task is aborted and still settles its own promise. */
    cancel(id: string): boolean {
        const index = this.waiting.findIndex(task => task.id === id);
        if (index < 0) {
            const controller = this.running.get(id);
            if (controller) controller.abort(new Error('QUEUE_CANCELLED'));
            return !!controller;
        }
        const [pending] = this.waiting.splice(index, 1);
        pending!.done();
        this.settle();
        return true;
    }

    /** Resolves once nothing is running or waiting. */
    idle(): Promise<void> {
        if (!this.size) return Promise.resolve();
        return new Promise(resolve => { this.settled.add(resolve); });
    }

    dispose(): void {
        this.disposed = true;
        for (const pending of this.waiting.splice(0)) pending.done();
        for (const controller of this.running.values()) controller.abort(new Error('QUEUE_DISPOSED'));
    }

    private start(task: QueueTask): Promise<void> {
        const controller = new AbortController();
        this.running.set(task.id, controller);
        let promise: Promise<void>;
        try { promise = task.run(controller.signal); }
        catch (error) { promise = Promise.reject(error); }
        // Failures belong to the task owner, which records them; they must never stall the queue.
        return promise.catch(() => { }).finally(() => { this.running.delete(task.id); this.drain(); });
    }

    private drain(): void {
        while (!this.disposed && this.running.size < this.limit && this.waiting.length) {
            const pending = this.waiting.shift()!;
            void this.start({ id: pending.id, run: async signal => { try { await pending.run(signal); } finally { pending.done(); } } });
        }
        this.settle();
    }

    private settle(): void {
        if (this.size) return;
        for (const resolve of this.settled) resolve();
        this.settled.clear();
    }
}

/** Money set aside before a paid call and replaced by the charged amount afterwards. Amounts are CNY. */
export class BudgetLedger {
    readonly cap: number;
    private reservedAmount = 0;
    private spentAmount = 0;
    constructor(cap: number) { if (!(cap >= 0)) throw new Error('BUDGET_CAP_INVALID'); this.cap = cap; }
    get reserved(): number { return this.reservedAmount; }
    get spent(): number { return this.spentAmount; }
    get remaining(): number { return Math.max(0, round(this.cap - this.spentAmount - this.reservedAmount)); }
    /** Returns false instead of throwing when the cap does not cover the amount. */
    reserve(amount: number): boolean {
        if (!Number.isFinite(amount) || amount < 0) throw new Error('BUDGET_AMOUNT_INVALID');
        if (amount > this.remaining) return false;
        this.reservedAmount = round(this.reservedAmount + amount);
        return true;
    }
    settle(reserved: number, charged: number): void {
        if (!Number.isFinite(reserved) || reserved < 0 || reserved > this.reservedAmount || !Number.isFinite(charged) || charged < 0) throw new Error('BUDGET_AMOUNT_INVALID');
        this.reservedAmount = round(this.reservedAmount - reserved);
        this.spentAmount = round(this.spentAmount + charged);
    }
}
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

import type { Reference } from './contracts.ts';
export type ReferenceFilter = 'all' | 'own' | 'reference' | 'selected';
export type ReferenceSort = 'newest' | 'oldest' | 'title';
export function referencePage(references: readonly Reference[], options: {
    identityId: string; query: string; filter: ReferenceFilter; sort: ReferenceSort;
    selected: readonly string[]; page: number; pageSize: number;
}) {
    const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
    const terms = normalize(options.query).trim().split(/\s+/).filter(Boolean);
    const own = references.filter(r => r.identityId === options.identityId);
    const matches = own.filter(r => {
        if (options.filter === 'selected' && !options.selected.includes(r.id)) return false;
        if (['own', 'reference'].includes(options.filter) && r.ownership !== options.filter) return false;
        const content = normalize(`${r.title}\n${r.url}\n${r.content}`);
        return terms.every(term => content.includes(term));
    });
    if (options.sort === 'newest') matches.reverse(); // Store append order is stable even within one millisecond.
    if (options.sort === 'title') matches.sort((a,b) => a.title.localeCompare(b.title));
    const size = [10,20,50].includes(options.pageSize) ? options.pageSize : 10;
    const pages = Math.max(1, Math.ceil(matches.length / size));
    const page = Math.max(1, Math.min(pages, Number.isFinite(options.page) ? Math.floor(options.page) : 1));
    return { total: own.length, matched: matches.length, page, pages, items: matches.slice((page-1)*size,page*size) };
}
export function referenceSearchUrl(query: string, engine: 'bing' | 'google'): string {
    const q = query.trim().slice(0,500);
    if (!q) return '';
    const url = new URL(engine === 'google' ? 'https://www.google.com/search' : 'https://www.bing.com/search');
    url.searchParams.set('q',q); return url.href;
}

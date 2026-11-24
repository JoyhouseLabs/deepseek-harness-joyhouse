import type { DatabaseSync } from 'node:sqlite';
import { normalizeGenerationProviderBaseUrl } from './aiai.ts';
import { parseMediaPrice, type MediaPrice } from './media-pricing.ts';
import type { MediaRatio } from './media-options.ts';

/** What a gateway model can do. Models are data here; only protocol families need code (see adapters.ts). */
export type CatalogKind = 'image' | 'video' | 'tts' | 'music';
export type CatalogProtocol = 'aiai-v1' | 'openai-media-v1';
export type Family = 'openai-image' | 'openai-video' | 'aiai-image' | 'aiai-video';
export interface ReferenceInput { image?: 'url' | 'base64' | 'both'; firstFrame?: boolean; lastFrame?: boolean; maxReferences?: number }
export interface CatalogOutputs { ratios: MediaRatio[]; resolutions: string[]; seconds?: { min: number; max: number; step: number }; voices?: string[] }
export interface CatalogDescriptor {
    id: string;
    kind: CatalogKind;
    status: 'verified' | 'experimental';
    /** Absent for gateways that do not publish one; the connection protocol then decides. */
    family?: Family;
    inputs: ReferenceInput;
    outputs: CatalogOutputs;
    price?: MediaPrice;
}
export type CatalogSource = 'gateway' | 'cached' | 'builtin';
export interface CatalogSnapshot { schema: 2; version: string; source: CatalogSource; fetchedAt: string | null; models: readonly CatalogDescriptor[] }
export type CatalogEntry = CatalogDescriptor & { available: boolean };
export interface CatalogView { source: CatalogSource; version: string; fetchedAt: string | null; models: CatalogEntry[] }
export interface ResolvedModel {
    id: string;
    kind: 'image' | 'video';
    family: Family;
    status: CatalogDescriptor['status'];
    inputs: ReferenceInput;
    outputs: CatalogOutputs;
    price?: MediaPrice;
    /** `unknown` models come from a custom gateway list, not from any catalog. */
    source: CatalogSource | 'unknown';
}
export interface CatalogRefreshOptions { baseUrl: string; apiKey?: string; transport?: typeof fetch }

const RATIOS: readonly MediaRatio[] = ['1:1', '9:16', '16:9'];
const KINDS: readonly CatalogKind[] = ['image', 'video', 'tts', 'music'];
const STATUSES: readonly CatalogDescriptor['status'][] = ['verified', 'experimental'];
const FAMILIES: readonly Family[] = ['openai-image', 'openai-video', 'aiai-image', 'aiai-video'];
const CACHE_ID = 2, MAX_MODELS = 200, MAX_RESPONSE_BYTES = 1024 * 1024;

// Used whenever the gateway publishes no catalog. Paid generation through the gateway has not been verified.
const BUILTIN: readonly CatalogDescriptor[] = [
    { id: 'gpt-image-2', kind: 'image', status: 'experimental', inputs: {}, outputs: { ratios: ['1:1', '9:16', '16:9'], resolutions: ['1024x1024', '1024x1792', '1792x1024'] } },
    { id: 'kling-video-v3', kind: 'video', status: 'experimental', inputs: {}, outputs: { ratios: ['1:1', '9:16', '16:9'], resolutions: ['720p'], seconds: { min: 4, max: 15, step: 1 } } },
];
export const BUILTIN_CATALOG: CatalogSnapshot = Object.freeze({ schema: 2, version: 'builtin-1', source: 'builtin', fetchedAt: null, models: Object.freeze([...BUILTIN]) });

function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function present(value: unknown, max: number): value is string { return typeof value === 'string' && value.trim().length > 0 && value.length <= max; }

function readInputs(value: unknown): ReferenceInput | null {
    if (value === undefined) return {};
    if (!record(value)) return null;
    const { image, firstFrame, lastFrame, maxReferences } = value;
    if (image !== undefined && !['url', 'base64', 'both'].includes(image as string)) return null;
    if ((firstFrame !== undefined && typeof firstFrame !== 'boolean') || (lastFrame !== undefined && typeof lastFrame !== 'boolean')) return null;
    if (maxReferences !== undefined && (typeof maxReferences !== 'number' || !Number.isInteger(maxReferences) || maxReferences < 1 || maxReferences > 8)) return null;
    if ((firstFrame === true || lastFrame === true) && image === undefined) return null;
    const inputs: ReferenceInput = {};
    if (image !== undefined) inputs.image = image as 'url' | 'base64' | 'both';
    if (firstFrame !== undefined) inputs.firstFrame = firstFrame;
    if (lastFrame !== undefined) inputs.lastFrame = lastFrame;
    if (maxReferences !== undefined) inputs.maxReferences = maxReferences;
    return inputs;
}

function readOutputs(value: unknown): CatalogOutputs | null {
    if (!record(value) || !Array.isArray(value.ratios) || !Array.isArray(value.resolutions)) return null;
    const listed: readonly unknown[] = value.ratios, resolutions: readonly unknown[] = value.resolutions;
    const ratios = RATIOS.filter(ratio => listed.includes(ratio));
    if (!ratios.length || resolutions.length > 16 || !resolutions.every(item => present(item, 32))) return null;
    const outputs: CatalogOutputs = { ratios, resolutions: resolutions as string[] };
    if (value.seconds !== undefined) {
        if (!record(value.seconds)) return null;
        const { min, max, step } = value.seconds;
        if (typeof min !== 'number' || typeof max !== 'number' || typeof step !== 'number' || ![min, max, step].every(Number.isFinite) || min <= 0 || step <= 0 || min > max || max > 3600) return null;
        outputs.seconds = { min, max, step };
    }
    if (value.voices !== undefined) {
        if (!Array.isArray(value.voices) || value.voices.length > 200 || !value.voices.every(item => present(item, 64))) return null;
        outputs.voices = value.voices as string[];
    }
    return outputs;
}

/** Lenient like the price reader: an unusable entry is dropped rather than failing the whole catalog. */
export function catalogDescriptor(value: unknown): CatalogDescriptor | null {
    if (!record(value) || !present(value.id, 256) || !/^[A-Za-z0-9._:-]+$/.test(value.id) || !KINDS.includes(value.kind as CatalogKind) || !STATUSES.includes(value.status as CatalogDescriptor['status'])) return null;
    const inputs = readInputs(value.inputs), outputs = readOutputs(value.outputs), family = value.family;
    if (!inputs || !outputs) return null;
    if (family !== undefined && (typeof family !== 'string' || !FAMILIES.includes(family as Family) || value.kind !== (family.endsWith('image') ? 'image' : 'video'))) return null;
    const descriptor: CatalogDescriptor = { id: value.id, kind: value.kind as CatalogKind, status: value.status as CatalogDescriptor['status'], inputs, outputs };
    if (family !== undefined) descriptor.family = family as Family;
    if (value.price !== undefined) {
        // Inside a descriptor the price inherits the model's id and kind; the gateway sends only currency, unit and rates.
        const price = record(value.price) ? parseMediaPrice({ ...value.price, id: value.id, kind: value.kind }) : null;
        if (!price) return null;
        descriptor.price = price;
    }
    return descriptor;
}

function readCatalog(value: unknown): CatalogSnapshot | null {
    if (!record(value) || value.schema !== 2 || typeof value.version !== 'string' || !(value.fetchedAt === null || typeof value.fetchedAt === 'string') || !Array.isArray(value.models)) return null;
    const models: CatalogDescriptor[] = [];
    for (const raw of value.models) {
        const descriptor = catalogDescriptor(raw);
        if (!descriptor) return null;
        models.push(descriptor);
    }
    return { schema: 2, version: value.version, source: 'gateway', fetchedAt: value.fetchedAt, models };
}

async function fetchCatalog(options: CatalogRefreshOptions): Promise<CatalogSnapshot | null> {
    let base: string;
    try { base = normalizeGenerationProviderBaseUrl(options.baseUrl, 'openai-media-v1'); }
    catch { return null; }
    const headers: Record<string, string> = { accept: 'application/json' };
    if (options.apiKey) headers.authorization = `Bearer ${options.apiKey.trim()}`;
    let response: Response;
    try { response = await (options.transport ?? fetch)(`${base}/creator/catalog`, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) }); }
    catch { return null; }
    if (!response.ok || !response.body) { await response.body?.cancel(); return null; }
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > MAX_RESPONSE_BYTES) { await reader.cancel(); return null; }
        chunks.push(chunk.value);
    }
    let data: unknown;
    try { data = JSON.parse(Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8')); }
    catch { return null; }
    if (!record(data) || data.schema !== 2 || !Array.isArray(data.models)) return null;
    const models: CatalogDescriptor[] = [];
    for (const raw of data.models) {
        const descriptor = catalogDescriptor(raw);
        if (descriptor && !models.some(model => model.id === descriptor.id && model.kind === descriptor.kind)) models.push(descriptor);
        if (models.length >= MAX_MODELS) break;
    }
    if (!models.length) return null;
    return { schema: 2, version: typeof data.version === 'string' ? data.version.slice(0, 80) : '', source: 'gateway', fetchedAt: new Date().toISOString(), models };
}

export class ModelCatalog {
    private readonly db: Pick<DatabaseSync, 'prepare'>;
    private readonly minIntervalMs: number;
    private fetched: { baseUrl: string; at: number } | null = null;
    constructor(db: Pick<DatabaseSync, 'prepare'>, minIntervalMs = 60_000) { this.db = db; this.minIntervalMs = minIntervalMs; }

    /** The last copy retrieved from the gateway, or null when there is none. No network access. */
    stored(): CatalogSnapshot | null {
        let document: unknown;
        try { document = (this.db.prepare('SELECT document FROM production_config WHERE id=?').get(CACHE_ID) as { document?: unknown } | undefined)?.document; }
        catch { return null; }
        if (typeof document !== 'string') return null;
        try { return readCatalog(JSON.parse(document)); }
        catch { return null; }
    }
    current(): CatalogSnapshot { return this.stored() ?? BUILTIN_CATALOG; }

    /** Gateway first, then the stored copy, then the built-in list. Never throws. */
    async refresh(options: CatalogRefreshOptions): Promise<CatalogSnapshot> {
        const previous = this.stored();
        if (previous && this.fetched?.baseUrl === options.baseUrl && Date.now() - this.fetched.at < this.minIntervalMs) return previous;
        const fetched = await fetchCatalog(options);
        if (fetched) {
            this.fetched = { baseUrl: options.baseUrl, at: Date.now() };
            try { this.db.prepare('INSERT INTO production_config VALUES (?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(CACHE_ID, JSON.stringify(fetched)); }
            catch { /* A closed store keeps the retrieved copy for this call only. */ }
            return fetched;
        }
        return previous ? { ...previous, source: 'cached' } : BUILTIN_CATALOG;
    }
}

export function familyFor(protocol: CatalogProtocol, kind: 'image' | 'video'): Family {
    return protocol === 'openai-media-v1' ? kind === 'image' ? 'openai-image' : 'openai-video' : kind === 'image' ? 'aiai-image' : 'aiai-video';
}
export function knownModel(catalog: CatalogSnapshot, kind: 'image' | 'video', id: string): boolean { return catalog.models.some(model => model.id === id && model.kind === kind); }
export function resolveModel(catalog: CatalogSnapshot, protocol: CatalogProtocol, kind: 'image' | 'video', id: string): ResolvedModel {
    const found = catalog.models.find(model => model.id === id && model.kind === kind);
    return {
        id, kind, family: found?.family ?? familyFor(protocol, kind), status: found?.status ?? 'experimental', inputs: found?.inputs ?? {},
        outputs: found?.outputs ?? { ratios: ['1:1', '9:16', '16:9'], resolutions: [] },
        ...(found?.price ? { price: found.price } : {}), source: found ? catalog.source : 'unknown',
    };
}
/** References leave the device as inline image data, so URL-only models cannot take a first frame yet. */
export function acceptsFirstFrame(model: ResolvedModel): boolean { return model.kind === 'video' && model.inputs.firstFrame === true && (model.inputs.image === 'base64' || model.inputs.image === 'both'); }
export function catalogView(catalog: CatalogSnapshot, whitelist: readonly string[]): CatalogView {
    return { source: catalog.source, version: catalog.version, fetchedAt: catalog.fetchedAt, models: catalog.models.map(model => ({ ...model, available: whitelist.includes(model.id) })) };
}

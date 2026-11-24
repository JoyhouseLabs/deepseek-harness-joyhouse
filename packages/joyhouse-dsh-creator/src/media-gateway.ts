import { cloudAuthorization } from './cloud-authorization.ts';
import { knownModel, type ModelCatalog } from './catalog.ts';
import { cloudGatewayFetch } from './gateway-transport.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { CreatorStore } from './store.ts';
import { fail, object, text } from './contracts.ts';
import { runtimeGenerationConfiguration } from './aiai.ts';
export const CLOUD_MEDIA_URL = 'https://gateway.joyhouse.chat/v1';
export const ACCOUNT_MEDIA_GRANT = 'LIFEOS_MEDIA_GATEWAY_GRANT';
export const accountMediaReference = /^LIFEOS_MEDIA_GATEWAY_[A-F0-9]{24}$/;
export type GatewayMode = 'custom' | 'cloud';
export type MediaProtocol = 'aiai-v1' | 'openai-media-v1';
export interface GatewayConfig {
    mode: GatewayMode;
    baseUrl: string;
    imageModel: string;
    videoModel: string;
    protocol: MediaProtocol;
    credentialId?: string;
    originAddress?: string;
    revision?: string;
    authorization?: 'account';
}
export interface MediaCredentials {
    read(id?: string): Promise<string | undefined>;
    write(value: string, id?: string): Promise<void>;
    accountGrant?(): Promise<string | undefined>;
}
interface GatewaySettings { schema: 2; mode: GatewayMode; custom: GatewayConfig; cloud: GatewayConfig }
const defaults = (mode: GatewayMode, legacyCredential = true): GatewayConfig => ({ mode, baseUrl: mode === 'cloud' ? CLOUD_MEDIA_URL : '', imageModel: 'gpt-image-2', videoModel: 'kling-video-v3', protocol: 'openai-media-v1', ...(mode === 'cloud' && legacyCredential ? { credentialId: 'cloud' } : {}) });

function accountConfig(value: string | undefined, now = Date.now() / 1000): GatewayConfig {
    const config = { ...defaults('cloud', false), authorization: 'account' as const };
    if (!value || value.length > 1024) return config;
    try {
        const grant = JSON.parse(value);
        if (typeof grant.reference === 'string' && accountMediaReference.test(grant.reference) &&
            Number.isSafeInteger(grant.expiresAt) && grant.expiresAt > now &&
            grant.imageModel === config.imageModel && grant.videoModel === config.videoModel) {
            const revision = createHash('sha256').update(`${grant.reference}:${grant.expiresAt}`).digest('hex');
            return { ...config, credentialId: grant.reference, revision };
        }
    } catch { /* 配置异常时等待桌面重新同步授权。 */ }
    return config;
}
export class MediaGatewaySettings {
    readonly store: CreatorStore;
    readonly credentials: MediaCredentials;
    readonly catalog: ModelCatalog;
    readonly cloudTransport: (originAddress?: string) => typeof fetch;
    constructor(store: CreatorStore, credentials: MediaCredentials, catalog: ModelCatalog, cloudTransport: (originAddress?: string) => typeof fetch = cloudGatewayFetch) { this.store = store; this.credentials = credentials; this.catalog = catalog; this.cloudTransport = cloudTransport; }
    settings(): GatewaySettings {
        const row = this.store.db.prepare('SELECT document FROM production_config WHERE id=1').get();
        const saved = row ? JSON.parse(row.document as string) : null;
        if (saved?.schema === 2) return saved;
        // Existing installations keep their provider and legacy credential reference.
        return { schema: 2, mode: 'custom', custom: { ...defaults('custom'), ...(saved ? {protocol:'aiai-v1' as const,...saved} : {}) }, cloud: defaults('cloud') };
    }
    async current(settings = this.settings()): Promise<GatewayConfig> {
        const manual = settings[settings.mode];
        if (!this.credentials.accountGrant || (manual.mode === 'custom' && manual.baseUrl) ||
            (manual.mode === 'cloud' && await this.credentials.read(manual.credentialId))) return manual;
        return accountConfig(await this.credentials.accountGrant());
    }
    async publicState() {
        const s = this.settings();
        const redact = async (c: GatewayConfig) => ({ revision:c.revision??'', mode: c.mode, baseUrl: c.baseUrl, imageModel: c.imageModel, videoModel: c.videoModel, protocol: c.protocol, authorization:c.authorization, configured: !!c.baseUrl && (c.authorization !== 'account' || !!c.credentialId) && !!await this.credentials.read(c.credentialId) });
        const custom = await redact(s.custom), cloud = await redact(s.cloud);
        return { ...await redact(await this.current(s)), custom, cloud, tts: process.platform === 'darwin' };
    }
    async cloudStatus(snapshot?: GatewayConfig) {
        const active = snapshot ?? await this.current();
        const c = active.mode === 'cloud' ? active : this.settings().cloud;
        if (c.authorization === 'account' && !c.credentialId) return {state:'disconnected' as const};
        const token=await this.credentials.read(c.credentialId);
        if (!token) return {state:'disconnected'};
        return cloudAuthorization(token,c.originAddress);
    }
    async connectCloud(input:unknown) {
        const d=object(input),token=text(d.token,4000,true).trim();
        if (!/^(?:sk-)?[A-Za-z0-9]{32,256}$/.test(token)) fail('CLOUD_AUTH_INVALID');
        const settings=this.settings();
        const status=await cloudAuthorization(token,settings.cloud.originAddress);
        if (status.state==='expired') fail('CLOUD_AUTH_EXPIRED');
        const credentialId=randomUUID();await this.credentials.write(token,credentialId);
        settings.cloud={...settings.cloud,credentialId,revision:randomUUID()};settings.mode='cloud';
        this.store.db.prepare('INSERT INTO production_config VALUES (1,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(JSON.stringify(settings));
        return status;
    }
    disconnectCloud() {
        const settings=this.settings();
        // Keep immutable old references for already-submitted jobs; a fresh empty ref disconnects new work.
        settings.cloud={...settings.cloud,credentialId:randomUUID(),revision:randomUUID()};
        this.store.db.prepare('INSERT INTO production_config VALUES (1,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(JSON.stringify(settings));
        return {disconnected:true};
    }
    async save(input: unknown) {
        const d = object(input), settings = this.settings();
        const mode = d.mode ?? settings.mode;
        if (mode !== 'cloud' && mode !== 'custom') fail('INVALID_INPUT');
        const old = settings[mode];
        const protocol = mode === 'cloud' ? 'openai-media-v1' : d.protocol ?? old.protocol;
        if (protocol !== 'aiai-v1' && protocol !== 'openai-media-v1') fail('INVALID_INPUT');
        const config = runtimeGenerationConfiguration(mode === 'cloud' ? CLOUD_MEDIA_URL : text(d.baseUrl, 2048, true), text(d.imageModel ?? old.imageModel, 256, true), text(d.videoModel ?? old.videoModel, 256, true), protocol);
        if (mode === 'cloud' && (!await this.known('image', config.imageModel) || !await this.known('video', config.videoModel))) fail('MEDIA_MODEL_UNAVAILABLE');
        let credentialId = old.credentialId;
        if (mode === 'cloud' && d.apiKey) fail('CLOUD_MANAGED_CREDENTIAL');
        if (mode === 'custom') {
            const key = d.apiKey ? text(d.apiKey, 4000, true) : '';
            if (config.baseUrl !== old.baseUrl && !key) fail('AIAI_KEY_FOR_URL');
            // New secrets get immutable references, so outstanding jobs keep the old key.
            if (key) { credentialId = randomUUID(); await this.credentials.write(key, credentialId); }
        }
        settings.mode = mode;
        settings[mode] = { mode, revision:randomUUID(), baseUrl: config.baseUrl, imageModel: config.imageModel, videoModel: config.videoModel, protocol, ...(mode === 'cloud' && old.originAddress ? {originAddress:old.originAddress} : {}), ...(credentialId ? { credentialId } : {}) };
        this.store.db.prepare('INSERT INTO production_config VALUES (1,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(JSON.stringify(settings));
        return { saved: true };
    }
    /** Cloud mode accepts only models the gateway catalog or the built-in list describes. */
    private async known(kind: 'image' | 'video', id: string): Promise<boolean> {
        if (knownModel(this.catalog.current(), kind, id)) return true;
        await this.catalog.refresh({ baseUrl: CLOUD_MEDIA_URL, transport: this.cloudTransport(this.settings().cloud.originAddress) });
        return knownModel(this.catalog.current(), kind, id);
    }
}

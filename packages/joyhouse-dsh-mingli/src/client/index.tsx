import { ModulePane, type Navigation, type WorkspaceProps } from '@joyhouse/ui';
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-locale/client';
import type { PluginDetailProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client';
import { createApi, type ClientApi } from './api.ts';
import { Studio } from './studio.tsx';
import { en, zh, type Key, type Translate } from './locales.ts';

declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap { 'joyhouse.mingli': Key }
}
export const inject = ['slots', 'locale', 'connection', 'joyhouseNavigation'];
interface Injected { navigation: Navigation; t: Translate; api: ClientApi }

/** Only this installed, enabled plugin owns the action on its bundle detail page. */
function OpenMingli({subject,navigation,t}:PluginDetailProps & Injected):React.JSX.Element|null {
    if(subject.kind!=='bundle'||subject.pkg.name!=='@joyhouse/dsh-mingli'||!subject.pkg.installed||!subject.pkg.enabled)return null;
    return <button type="button" onClick={()=>navigation.open('mingli')} style={{
        padding:'8px 14px',border:'1px solid var(--dsw-alias-border-l2)',borderRadius:8,
        background:'var(--dsw-alias-bg-module-platform)',color:'var(--dsw-alias-label-primary)',font:'inherit',cursor:'pointer',
    }}>{t('openPlugin')}</button>;
}
function MingliPanel({ navigation, state, controls, api, t }: WorkspaceProps & Injected): React.JSX.Element {
    return <ModulePane id="mingli" state={state}>
        {state.visited.includes('mingli') && <Studio api={api} t={t} controls={controls} close={() => navigation.chat()}/>}
    </ModulePane>;
}
export function apply(ctx: ClientContext): void {
    ctx.effect(() => ctx.locale.register('joyhouse.mingli', { zh, en }), 'mingli: locales');
    const navigation = ctx.get('joyhouseNavigation') as Navigation;
    const connection = ctx.get('connection') as ConnectionHandle | undefined;
    if (!connection) throw new Error('MINGLI_CONNECTION_UNAVAILABLE');
    const t = ctx.locale.bind('joyhouse.mingli') as Translate, api = createApi(connection.rpc);
    ctx.effect(()=>()=>{if(navigation.getSnapshot().active==='mingli')navigation.chat()},'mingli: close its workspace on unload');
    ctx.slots.inject('plugins.detail.actions', () => ctx.slots.register({
        name:'plugins.detail.actions',id:'joyhouse-mingli-open',locale:'joyhouse.mingli',inject:()=>({t,api,navigation}),
    },OpenMingli));
    ctx.slots.inject('joyhouse.workspace', () => ctx.slots.register({ name: 'joyhouse.workspace', id: 'joyhouse-mingli-panel', locale: 'joyhouse.mingli', inject: () => ({ t, api }) }, MingliPanel));
}

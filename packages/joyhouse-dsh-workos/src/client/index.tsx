import { ModulePane, useNavigation, type Navigation, type WorkspaceProps } from '@joyhouse/ui';
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-ui-settings/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client';
import type {} from '@deepseek-ai/dsh-client-locale/client';
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import { createApi, type ClientApi } from './api.ts';
import { Workspace } from './workspace.tsx';
import { en, zh, type Key, type Translate } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        'joyhouse.workos': Key;
    }
}
export const inject = ['slots', 'locale', 'connection', 'joyhouseNavigation'];
interface Injected {
    navigation: Navigation;
    t: Translate;
    api: ClientApi;
}
function Action({ wide, t, navigation }: PropsRuntime<'sidebar.footer.action'> & Injected): React.JSX.Element {
    const state = useNavigation(navigation);
    return (
        <div data-joyhouse-sidebar-action style={{ display: 'flex', flexDirection: 'column', width: wide ? '100%' : 36, minWidth: 0 }}>
            <style>{`[data-slot="sidebar.footer.action"] { display: flex !important; flex-direction: column; align-items: stretch; gap: 0; width: 100%; min-width: 0; } [data-joyhouse-sidebar-trigger]:hover { background: var(--dsw-alias-interactive-bg-hover) !important; }`}</style>
            <button
                data-joyhouse-sidebar-trigger
                type="button"
                title={t('entry')}
                aria-label={t('entry')}
                aria-current={state.active === 'workos' ? 'page' : undefined}
                onClick={() => navigation.open('workos')}
                style={{
                    display: 'flex', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center',
                    gap: wide ? 'var(--dsh-sidebar-label-gap, 6px)' : 0, width: wide ? '100%' : 36,
                    height: wide ? 42 : 36, margin: wide ? '4px 0' : '8px 0 10px',
                    padding: wide ? '0 calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px))' : 0, boxSizing: 'border-box', flexShrink: 0,
                    border: 0, borderInline: wide ? 'var(--dsh-sidebar-paint-inset, 3px) solid transparent' : 0, backgroundClip: wide ? 'padding-box' : 'border-box', borderRadius: 'var(--dsw-radius-md, 12px)', background: 'transparent',
                    color: 'inherit', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14,
                    lineHeight: '22px', textAlign: 'left', overflow: 'hidden',
                }}
            >
                <svg aria-hidden="true" width={wide ? 16 : 18} height={wide ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: `0 0 ${wide ? 16 : 18}px` }}>
                    <path d="M3 21V7h12v14M15 11h6v10M7 11h4M7 15h4M7 19h4M1 21h22M7 7V3h4v4"/>
                </svg>
                {wide && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('entry')}</span>}
            </button>
        </div>
    );
}
function WorkPanel({ navigation, state, controls, api, t }: WorkspaceProps & Injected): React.JSX.Element {
    return <ModulePane id="workos" state={state}>
        {state.visited.includes('workos') && <Workspace api={api} t={t} controls={controls} close={() => navigation.chat()}/>}
    </ModulePane>;
}
export function apply(ctx: ClientContext): void {
    ctx.effect(() => ctx.locale.register('joyhouse.workos', { zh, en }), 'workos: locales');
    const navigation = ctx.get('joyhouseNavigation') as Navigation;
    const connection = ctx.get('connection') as ConnectionHandle | undefined;
    if (!connection)
        throw new Error('CREATOR_CONNECTION_UNAVAILABLE');
    const t = ctx.locale.bind('joyhouse.workos') as Translate, api = createApi(connection.rpc);
    ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: 'joyhouse-workos', order: -7, inject: (): Injected => ({ t, api, navigation }) }, Action));
    ctx.slots.inject('joyhouse.workspace', () => ctx.slots.register({ name: 'joyhouse.workspace', id: 'joyhouse-workos-panel', inject: () => ({ t, api }) }, WorkPanel));
}

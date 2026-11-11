import { useState } from 'react';
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-ui-settings/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client';
import type {} from '@deepseek-ai/dsh-client-locale/client';
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import { createApi, type ClientApi } from './api.ts';
import { Studio } from './studio.tsx';
import { en, zh, type Key, type Translate } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        'joyhouse.creator': Key;
    }
}
export const inject = ['slots', 'locale', 'connection'];
interface Injected {
    t: Translate;
    api: ClientApi;
}
function Action({ wide, t, api }: PropsRuntime<'sidebar.footer.action'> & Injected): React.JSX.Element {
    const [open, setOpen] = useState(false);
    return (
        <div data-joyhouse-sidebar-action style={{ display: 'flex', flexDirection: 'column', width: wide ? '100%' : 36, minWidth: 0 }}>
            <style>{`[data-slot="sidebar.footer.action"] { display: flex !important; flex-direction: column; align-items: stretch; gap: 0; width: 100%; min-width: 0; } [data-joyhouse-sidebar-trigger]:hover { background: var(--dsw-alias-interactive-bg-hover) !important; }`}</style>
            <button
                data-joyhouse-sidebar-trigger
                type="button"
                title={t('entry')}
                aria-label={t('entry')}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
                style={{
                    display: 'flex', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center',
                    gap: wide ? 8 : 0, width: wide ? 'calc(100% + 4px)' : 36,
                    height: wide ? 42 : 36, margin: wide ? '4px -2px' : '8px 0 10px',
                    padding: wide ? '0 10px 0 8px' : 0, boxSizing: 'border-box', flexShrink: 0,
                    border: 0, borderRadius: wide ? 12 : '50%', background: 'transparent',
                    color: 'inherit', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14,
                    lineHeight: '22px', textAlign: 'left', overflow: 'hidden',
                }}
            >
                <svg aria-hidden="true" width={wide ? 16 : 18} height={wide ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: `0 0 ${wide ? 16 : 18}px` }}>
                    <path d="M14 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-9M15 3l6 6M10 14l-1 4 4-1 9-9-3-3-9 9Z"/>
                </svg>
                {wide && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('entry')}</span>}
            </button>
            {open && <Studio api={api} t={t} close={() => setOpen(false)}/>}
        </div>
    );
}
export function apply(ctx: ClientContext): void {
    ctx.effect(() => ctx.locale.register('joyhouse.creator', { zh, en }), 'creator: locales');
    const connection = ctx.get('connection') as ConnectionHandle | undefined;
    if (!connection)
        throw new Error('CREATOR_CONNECTION_UNAVAILABLE');
    const t = ctx.locale.bind('joyhouse.creator') as Translate, api = createApi(connection.rpc);
    ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: 'joyhouse-creator', order: -8, inject: (): Injected => ({ t, api }) }, Action));
}

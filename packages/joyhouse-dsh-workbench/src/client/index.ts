/** JoyHouse product onboarding and workbench entries in documented DSH slots. */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: supplies the layout-owned `sidebar` slot declaration used by the
// sidebar package's exported contract.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { JoyHouseWorkbenchAction } from './workbench-action.tsx'
import { JoyHouseGatewaySettings } from './gateway-settings.tsx'
import type { JoyHouseGatewayInjected } from './gateway-settings.tsx'
import { JoyHouseKnowledgeAction, KNOWLEDGE_OPEN_EVENT } from './knowledge/knowledge-action.tsx'
import type { KnowledgeInjected } from './knowledge/knowledge-action.tsx'
import { en, zh, type JoyHouseKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** JoyHouse product onboarding and workbench copy. */
    'joyhouse.workbench': JoyHouseKey
  }
}

const NS = 'joyhouse.workbench'

/** The client services required for locale-aware onboarding and sidebar UI. */
export const inject = ['slots', 'locale']

/**
 * Registers the workbench trigger and knowledge entry in the official sidebar.
 * @param ctx - DSH browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'joyhouse-workbench: copy dictionaries')
  const t = ctx.locale.bind(NS) as JoyHouseGatewayInjected['t']

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'joyhouse-gateway',
    order: 20,
    label: () => t('gatewayEntry'),
    inject: (): JoyHouseGatewayInjected => ({ t }),
  }, JoyHouseGatewaySettings))

  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'joyhouse-workbench',
    order: -10,
    inject: (): JoyHouseGatewayInjected => ({ t }),
  }, JoyHouseWorkbenchAction))

  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'joyhouse-knowledge',
    order: -9,
    inject: (): KnowledgeInjected => ({ t: t as KnowledgeInjected['t'] }),
  }, JoyHouseKnowledgeAction))
}

export { KNOWLEDGE_OPEN_EVENT }

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { Navigation } from '@joyhouse/ui'
import { JoyHouseKnowledgeAction, KnowledgePanel } from './knowledge/knowledge-action.tsx'
import type { KnowledgeInjected } from './knowledge/knowledge-action.tsx'
import { en, zh, type KnowledgeKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'joyhouse.knowledge': KnowledgeKey }
}

export const inject = ['slots', 'locale', 'joyhouseNavigation']
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register('joyhouse.knowledge', { en, zh }), 'knowledge: locales')
  const navigation = ctx.get('joyhouseNavigation') as Navigation
  const t = ctx.locale.bind('joyhouse.knowledge') as KnowledgeInjected['t']
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'joyhouse-knowledge', order: -9,
    inject: (): KnowledgeInjected => ({ t, navigation }),
  }, JoyHouseKnowledgeAction))
  ctx.slots.inject('joyhouse.workspace', () => ctx.slots.register({
    name: 'joyhouse.workspace', id: 'knowledge', inject: () => ({ t }),
  }, KnowledgePanel))
}
export { KNOWLEDGE_OPEN_EVENT } from './knowledge/knowledge-action.tsx'

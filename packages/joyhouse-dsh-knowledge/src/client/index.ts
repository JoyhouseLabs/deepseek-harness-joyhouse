import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { JoyHouseKnowledgeAction } from './knowledge/knowledge-action.tsx'
import type { KnowledgeInjected } from './knowledge/knowledge-action.tsx'
import { en, zh, type KnowledgeKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'joyhouse.knowledge': KnowledgeKey }
}

export const inject = ['slots', 'locale']
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register('joyhouse.knowledge', { en, zh }), 'knowledge: locales')
  const t = ctx.locale.bind('joyhouse.knowledge') as KnowledgeInjected['t']
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'joyhouse-knowledge', order: -9,
    inject: (): KnowledgeInjected => ({ t }),
  }, JoyHouseKnowledgeAction))
}
export { KNOWLEDGE_OPEN_EVENT } from './knowledge/knowledge-action.tsx'

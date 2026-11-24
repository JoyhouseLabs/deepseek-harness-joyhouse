import type {} from '@deepseek-ai/dsh-client-ui-slots'

// The rc.2 conversation client declarations also require editor devDependencies.
// Keep this slot aligned with ui-conversation/src/client/contract/slots.ts.
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'conversation.hero.brand.mark': {
      kind: 'single'
      scope: 'root'
      owner: { size: number; className?: string | undefined }
    }
  }
}

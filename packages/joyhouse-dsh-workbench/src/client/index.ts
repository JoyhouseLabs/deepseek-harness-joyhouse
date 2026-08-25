/** Minimal JoyHouse workbench entry in the official DSH sidebar. */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: supplies the layout-owned `sidebar` slot declaration used by the
// sidebar package's exported contract.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { JoyHouseWorkbenchAction } from './workbench-action.tsx'

/** The client services required for the sidebar contribution. */
export const inject = ['slots']

/**
 * Registers the workbench trigger in the official sidebar footer.
 * @param ctx - DSH browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'joyhouse-workbench',
    order: -10,
  }, JoyHouseWorkbenchAction))
}

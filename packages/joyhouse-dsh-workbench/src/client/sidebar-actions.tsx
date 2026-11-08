import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { JoyHouseGatewayInjected } from './gateway-settings.tsx'
import { JoyHouseWorkbenchAction } from './workbench-action.tsx'

type SidebarActionsProps = PropsRuntime<'sidebar.footer.action'> & InjectFace<JoyHouseGatewayInjected>

/** Own the vertical layout inside the upstream footer's horizontal slot row. */
export function JoyHouseSidebarActions(props: SidebarActionsProps): React.JSX.Element {
  const { wide } = props
  return (
    <div data-joyhouse-sidebar-action style={{ display: 'flex', flexDirection: 'column', gap: 4, width: wide ? '100%' : 36, minWidth: 0 }}>
      <style>{`[data-slot="sidebar.footer.action"] { display: flex !important; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; min-width: 0; }`}</style>
      <JoyHouseWorkbenchAction {...props} />
    </div>
  )
}

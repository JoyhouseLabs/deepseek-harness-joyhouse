import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { JoyHouseGatewayInjected } from './gateway-settings.tsx'
import { JoyHouseWorkbenchAction } from './workbench-action.tsx'
import { JoyHouseKnowledgeAction } from './knowledge/knowledge-action.tsx'
import type { KnowledgeInjected } from './knowledge/knowledge-action.tsx'

type SidebarActionsProps = PropsRuntime<'sidebar.footer.action'> & InjectFace<JoyHouseGatewayInjected>

/** Own the vertical layout inside the upstream footer's horizontal slot row. */
export function JoyHouseSidebarActions(props: SidebarActionsProps): React.JSX.Element {
  const { wide, t } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: wide ? '100%' : 36, minWidth: 0 }}>
      <JoyHouseWorkbenchAction {...props} />
      <JoyHouseKnowledgeAction {...props} t={t as KnowledgeInjected['t']} />
    </div>
  )
}

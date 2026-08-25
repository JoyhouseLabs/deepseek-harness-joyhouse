import { useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/** Props supplied by the official sidebar footer slot. */
type WorkbenchActionProps = PropsRuntime<'sidebar.footer.action'>

const MARKET_ITEMS = [
  { name: 'JoyHouse Research', detail: '将研究任务组织为可回看成果。', status: '即将开放' },
  { name: 'JoyHouse Growth', detail: '将目标、行动和复盘连成持续循环。', status: '内部预览' },
]

/**
 * Static P0 workbench panel. It proves that JoyHouse can extend the official
 * React client without replacing the agent conversation or tool surfaces.
 */
export function JoyHouseWorkbenchAction({ wide }: WorkbenchActionProps): React.JSX.Element {
  const [open, setOpen] = useState(false)

  return <>
    <button
      type="button"
      title="打开 JoyHouse 工作台"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
      style={{
        border: 0,
        background: 'transparent',
        color: 'inherit',
        cursor: 'pointer',
        font: 'inherit',
        padding: wide ? '8px 10px' : '8px',
      }}
    >
      {wide ? 'JoyHouse 工作台' : 'JH'}
    </button>
    {open && <section
      role="dialog"
      aria-modal="true"
      aria-label="JoyHouse 工作台"
      style={{
        position: 'fixed',
        zIndex: 1000,
        inset: '10vh 12vw auto',
        maxWidth: 640,
        padding: 24,
        borderRadius: 16,
        color: '#1e293b',
        background: '#ffffff',
        boxShadow: '0 24px 80px rgba(15, 23, 42, .25)',
      }}
    >
      <button type="button" onClick={() => setOpen(false)} style={{ float: 'right', border: 0, background: 'transparent', cursor: 'pointer' }}>关闭</button>
      <p style={{ margin: 0, color: '#64748b', fontSize: 12, letterSpacing: '.08em' }}>JOYHOUSE × DSH</p>
      <h2>个人工作台</h2>
      <p>这是最小迁移原型。对话、工具、审批和工作区仍由官方 DeepSeek Harness 提供。</p>
      <h3>内部 Market</h3>
      <ul style={{ paddingLeft: 20 }}>
        {MARKET_ITEMS.map(item => <li key={item.name} style={{ marginBottom: 12 }}>
          <strong>{item.name}</strong><br />
          <span>{item.detail} · {item.status}</span>
        </li>)}
      </ul>
      <p style={{ color: '#64748b', fontSize: 13 }}>此原型不处理付款、授权、下载或插件安装。</p>
    </section>}
  </>
}

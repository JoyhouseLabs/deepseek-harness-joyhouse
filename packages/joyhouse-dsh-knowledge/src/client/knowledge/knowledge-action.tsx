/**
 * 侧边栏底部「知识库」入口：由独立资料中心插件在官方底部插槽中
 * 排列在工作台按钮下方。工作台弹窗的 KNOWLEDGE 卡片通过
 * `joyhouse:knowledge:open` 事件打开同一个工作区。
 */
import { useEffect, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { KnowledgeWorkspace } from './knowledge-workspace.tsx'

/** 打开知识库工作区的窗口内事件（同一 iframe 文档内广播）。 */
export const KNOWLEDGE_OPEN_EVENT = 'joyhouse:knowledge:open'

export interface KnowledgeInjected {
  t: (key: string) => string
}

type KnowledgeActionProps = PropsRuntime<'sidebar.footer.action'> & KnowledgeInjected

export function JoyHouseKnowledgeAction({ wide, t }: KnowledgeActionProps): React.JSX.Element {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onOpenRequest = (): void => setOpen(true)
    window.addEventListener(KNOWLEDGE_OPEN_EVENT, onOpenRequest)
    return () => window.removeEventListener(KNOWLEDGE_OPEN_EVENT, onOpenRequest)
  }, [])

  return (
    <div data-joyhouse-sidebar-action style={{ width: wide ? '100%' : 36, minWidth: 0 }}>
      <style>{`div:has(> [data-joyhouse-sidebar-action]) { flex-direction: column; align-items: stretch; gap: 4px; }`}</style>
      <button
        type="button"
        title={t('knowledgeOpen')}
        aria-label={t('knowledgeOpen')}
        onClick={() => setOpen(true)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center',
          gap: 9, width: '100%', minHeight: 36, padding: wide ? '6px 10px' : 6,
          border: 0, borderRadius: 9, background: 'transparent', color: 'inherit',
          cursor: 'pointer', font: 'inherit', textAlign: 'left',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'grid', placeItems: 'center', width: 24, height: 24, flex: '0 0 24px',
            borderRadius: 8, color: '#fff7de', fontSize: 11,
            background: 'linear-gradient(145deg, #3c3153, #1c1830 70%)',
            boxShadow: 'inset 0 0 0 1px rgba(215,184,255,.32)',
            fontWeight: 800, letterSpacing: '-.04em',
          }}
        >
          知
        </span>
        {wide && (
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t('knowledgeEntry')}
          </span>
        )}
      </button>
      {open && <KnowledgeWorkspace t={t} open={open} onClose={() => setOpen(false)} />}
    </div>
  )
}

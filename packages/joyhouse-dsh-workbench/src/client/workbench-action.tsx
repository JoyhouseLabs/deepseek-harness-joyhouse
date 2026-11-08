import { useEffect, useId, useRef, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { JoyHouseGatewayInjected } from './gateway-settings.tsx'

/** Props supplied by the official sidebar footer slot. */
type WorkbenchActionProps = PropsRuntime<'sidebar.footer.action'> & InjectFace<JoyHouseGatewayInjected>

const WORKSPACES = [
  {
    eyebrow: 'NOW',
    name: 'Agent 工作区',
    detail: '继续使用 Harness 的会话、工具、审批与工作区能力。',
    status: '当前可用',
    color: '#6ee7c7',
    action: undefined,
  },
  {
    eyebrow: 'KNOWLEDGE',
    name: '知识库',
    detail: '本地 Markdown vault，双链与标签组织，Obsidian 兼容。',
    status: '当前可用',
    color: '#e8c37a',
    action: 'knowledge',
  },
  {
    eyebrow: 'RESEARCH',
    name: '研究工作台',
    detail: '把研究任务、来源和结论组织为可回看的成果。',
    status: '规划中',
    color: '#80bfff',
    action: undefined,
  },
  {
    eyebrow: 'GROWTH',
    name: '成长工作台',
    detail: '将目标、行动与复盘串成持续推进的个人循环。',
    status: '规划中',
    color: '#d7b8ff',
    action: undefined,
  },
] as const

/** JoyHouse product surface contributed to the official DSH sidebar. */
export function JoyHouseWorkbenchAction({ wide, t }: WorkbenchActionProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    closeRef.current?.focus()
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      triggerRef.current?.focus()
    }
  }, [open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title="打开 JoyHouse 工作台"
        aria-label="打开 JoyHouse 工作台"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: wide ? 'flex-start' : 'center',
          gap: 9,
          width: '100%',
          minHeight: 36,
          padding: wide ? '6px 10px' : 6,
          border: 0,
          borderRadius: 9,
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
          font: 'inherit',
          textAlign: 'left',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 24,
            height: 24,
            flex: '0 0 24px',
            borderRadius: 8,
            color: '#ecfff9',
            background: 'linear-gradient(145deg, #153c42, #0a222c 70%)',
            boxShadow: 'inset 0 0 0 1px rgba(110, 231, 199, .32)',
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: '-.04em',
          }}
        >
          JH
        </span>
        {wide && (
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            JoyHouse 工作台
          </span>
        )}
      </button>

      {open && (
        <div
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setOpen(false)
          }}
          style={{
            position: 'fixed',
            zIndex: 1000,
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            background: 'rgba(4, 12, 18, .66)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            style={{
              position: 'relative',
              width: 'min(720px, 100%)',
              maxHeight: 'min(760px, calc(100vh - 40px))',
              overflowY: 'auto',
              border: '1px solid rgba(123, 226, 199, .2)',
              borderRadius: 24,
              color: '#eaf7f4',
              background: 'linear-gradient(145deg, #102d32 0%, #081923 52%, #0c1422 100%)',
              boxShadow: '0 32px 100px rgba(0, 0, 0, .45)',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                overflow: 'hidden',
                borderRadius: 24,
                pointerEvents: 'none',
              }}
            >
              <span style={{ position: 'absolute', top: -90, right: -40, width: 260, height: 260, borderRadius: '50%', background: 'rgba(76, 210, 178, .12)', filter: 'blur(24px)' }} />
              <span style={{ position: 'absolute', bottom: -140, left: -80, width: 300, height: 300, borderRadius: '50%', background: 'rgba(74, 123, 218, .13)', filter: 'blur(30px)' }} />
            </div>

            <div style={{ position: 'relative', padding: 'clamp(24px, 5vw, 42px)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20 }}>
                <div>
                  <p style={{ margin: '0 0 12px', color: '#76e0c3', fontSize: 11, fontWeight: 750, letterSpacing: '.16em' }}>
                    JOYHOUSE · PERSONAL AGENT OS
                  </p>
                  <h2 id={titleId} style={{ margin: 0, fontSize: 'clamp(28px, 5vw, 42px)', lineHeight: 1.08, letterSpacing: '-.035em' }}>
                    让智能体成为你的长期工作伙伴
                  </h2>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="关闭 JoyHouse 工作台"
                  onClick={() => setOpen(false)}
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 34,
                    height: 34,
                    flex: '0 0 34px',
                    border: '1px solid rgba(255, 255, 255, .13)',
                    borderRadius: 11,
                    color: '#d9ebe6',
                    background: 'rgba(255, 255, 255, .055)',
                    cursor: 'pointer',
                    fontSize: 20,
                    lineHeight: 1,
                  }}
                >
                  ×
                </button>
              </div>

              <p style={{ maxWidth: 560, margin: '18px 0 28px', color: '#9db9b5', fontSize: 15, lineHeight: 1.7 }}>
                JoyHouse 拥有产品体验与个人工作台；DeepSeek Harness 提供经过验证的会话、工具、审批和本地运行能力。
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                {WORKSPACES.map(workspace => (
                  <article
                    key={workspace.name}
                    onClick={() => {
                      if (workspace.action === 'knowledge') {
                        window.dispatchEvent(new CustomEvent('joyhouse:knowledge:open'))
                        setOpen(false)
                      }
                    }}
                    style={{
                      minHeight: 164,
                      padding: 18,
                      border: '1px solid rgba(255, 255, 255, .09)',
                      borderRadius: 16,
                      background: 'rgba(255, 255, 255, .045)',
                      cursor: workspace.action === 'knowledge' ? 'pointer' : 'default',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ color: workspace.color, fontSize: 10, fontWeight: 750, letterSpacing: '.14em' }}>{workspace.eyebrow}</span>
                      <span style={{ color: '#78928f', fontSize: 11 }}>{workspace.status}</span>
                    </div>
                    <h3 style={{ margin: '28px 0 8px', fontSize: 17, lineHeight: 1.2 }}>{workspace.name}</h3>
                    <p style={{ margin: 0, color: '#91aaa7', fontSize: 13, lineHeight: 1.55 }}>{workspace.detail}</p>
                  </article>
                ))}
              </div>

              <div style={{ marginTop: 24 }}>
                <a href="https://island.joyhouse.chat" target="_blank" rel="noopener noreferrer" style={{ color: '#7ee7ca', fontSize: 15 }}>
                  {t('islandEntry')}
                </a>
                <p style={{ color: '#9db9b5', fontSize: 13, lineHeight: 1.6 }}>{t('islandDetail')}</p>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginTop: 24,
                  paddingTop: 20,
                  borderTop: '1px solid rgba(255, 255, 255, .08)',
                  color: '#78928f',
                  fontSize: 11,
                }}
              >
                <span>JoyHouse · 独立 UI 插件</span>
                <span>托管 profile · 固定运行时 · 本地优先</span>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

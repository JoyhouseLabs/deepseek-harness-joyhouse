import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

export function LifeOSBrandMark({ size }: PropsRuntime<'sidebar.brand.mark'>): React.JSX.Element {
  return <span style={{ display: 'grid', placeItems: 'center', width: size, height: size, borderRadius: 7,
    background: 'var(--dsw-alias-bg-module-platform)', color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)', fontSize: size * .38, fontWeight: 800 }}>JH</span>
}

export function LifeOSBrandName(): React.JSX.Element {
  return <span title="Joyhouse Life OS" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.15, gap: 2 }}>
    <span style={{ fontSize: 17, fontWeight: 650, color: 'var(--dsw-alias-label-primary)' }}>Joyhouse</span>
    <span style={{ fontSize: 10, letterSpacing: '.12em', color: 'var(--dsw-alias-label-secondary)' }}>Life OS</span>
  </span>
}

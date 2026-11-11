import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

export function LifeOSBrandMark({ size }: PropsRuntime<'sidebar.brand.mark'>): React.JSX.Element {
  return <span style={{ display: 'grid', placeItems: 'center', width: size, height: size, borderRadius: 7,
    background: 'var(--dsw-alias-bg-module-platform)', color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)', fontSize: size * .38, fontWeight: 800 }}>JH</span>
}

export function LifeOSBrandName(): React.JSX.Element {
  return <span title="Life OS" style={{ display: 'block', minWidth: 0, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 17, fontWeight: 650, lineHeight: 1.2, color: 'var(--dsw-alias-label-primary)' }}>
    Life OS
  </span>
}

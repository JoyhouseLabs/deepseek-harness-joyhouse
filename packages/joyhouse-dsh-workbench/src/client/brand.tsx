import { product } from './product.ts'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { WorkbenchTranslate } from './locales.ts'

export function LifeOSBrandMark({ size }: Pick<PropsRuntime<'sidebar.brand.mark'>, 'size'>): React.JSX.Element {
  if (product.brandMark) {
    return <img src={product.brandMark} alt="" width={size} height={size} style={{ display: 'block', flexShrink: 0 }} />
  }
  return <span style={{ display: 'grid', placeItems: 'center', width: size, height: size, borderRadius: 7,
    background: 'var(--dsw-alias-bg-module-platform)', color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)', fontSize: size * .38, fontWeight: 800 }}>JH</span>
}

export function LifeOSBrandName(): React.JSX.Element {
  return <span title={product.name} style={{ display: 'block', flexShrink: 0, whiteSpace: 'nowrap', fontSize: 16, letterSpacing: 0, fontWeight: 650, lineHeight: 1.2, color: 'var(--dsw-alias-label-primary)' }}>
    {product.name}
  </span>
}

// Harness provides a mark slot beside its title and preview badge, but no title slot.
// Scope the title override to this mounted contribution so the native fallback works on unload.
const heroStyles = `
  span:has(> [data-slot="conversation.hero.brand.mark"] .joyhouse-hero-title) {
    max-width: 100%;
    min-width: 0;
    column-gap: 10px;
  }
  span:has(> [data-slot="conversation.hero.brand.mark"] .joyhouse-hero-title) + span > span:first-child {
    display: none;
  }
  .joyhouse-hero-title {
    margin: 0;
    min-width: 0;
    font: inherit;
    text-align: center;
    text-wrap: balance;
    line-break: strict;
  }
`

export function LifeOSHeroBrand({ size, t }: Pick<PropsRuntime<'conversation.hero.brand.mark'>, 'size'> & WorkbenchTranslate): React.JSX.Element {
  return <>
    <style>{heroStyles}</style>
    <LifeOSBrandMark size={size} />
    <h1 className="joyhouse-hero-title">{t('heroHeadline')}</h1>
  </>
}

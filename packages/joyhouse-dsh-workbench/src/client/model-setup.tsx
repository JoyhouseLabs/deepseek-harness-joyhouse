import { useEffect, useId, useRef } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { GatewayAuthorization } from './gateway-authorization.tsx'
import type { WorkbenchTranslate } from './locales.ts'

const buttonStyle = { padding: '6px 12px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, color: 'inherit', background: 'transparent' }

export function ModelSetup({ complete, useApiKey, t }: PropsRuntime<'settings.models.sign-in'> & WorkbenchTranslate) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} aria-labelledby={heading} onCancel={event => { event.preventDefault(); complete() }}
    style={{ width: 'min(430px, calc(100% - 32px))', padding: 26, borderRadius: 18, border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' }}>
    <h2 id={heading} style={{ margin: '0 0 12px', fontSize: '1.25em' }}>{t('modelSetupTitle')}</h2>
    <p style={{ margin: 0, lineHeight: 1.65 }}>{t('modelSetupDescription')}</p>
    <GatewayAuthorization t={t} onReady={complete}/>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
      <button type="button" style={buttonStyle} onClick={useApiKey}>{t('modelSetupApiKey')}</button>
      <button type="button" style={buttonStyle} onClick={complete}>{t('modelSetupLater')}</button>
    </div>
  </dialog>
}

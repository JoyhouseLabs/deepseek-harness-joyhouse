import { useEffect, useRef, useState } from 'react'
import { requestAccount, type AccountMethod, type AccountStatus } from './account-bridge.ts'
import type { WorkbenchTranslate } from './locales.ts'

export function GatewayAuthorization({ t, onReady }: WorkbenchTranslate & { onReady?: () => void }) {
  const [account, setAccount] = useState<AccountStatus>({})
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const active = useRef(false)
  const inFlight = useRef(false)

  async function run(method: AccountMethod) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFailed(false)
    try {
      const result = await requestAccount(method)
      if (active.current) setAccount(result)
    } catch {
      if (active.current) setFailed(true)
    } finally {
      inFlight.current = false
      if (active.current) setBusy(false)
    }
  }

  useEffect(() => {
    active.current = true
    void run('status')
    return () => { active.current = false }
  }, [])

  useEffect(() => {
    if (account.phase !== 'pending') return
    const timer = setInterval(() => void run('status'), 5000)
    return () => clearInterval(timer)
  }, [account.phase])

  const ready = account.gateway === 'ready'
  useEffect(() => { if (ready) onReady?.() }, [ready, onReady])

  if (account.gateway === 'manual' && !failed) return null
  const pending = account.phase === 'pending'
  const signedOut = account.phase === 'signed-out'
  const action = signedOut ? 'start' : pending ? 'reopen' : 'sync-gateway'
  const label = signedOut ? t('accountGatewaySignIn') : pending ? t('accountReopen') : t('accountGatewayClaim')

  return <div style={{ marginBlockStart: 12, fontSize: '0.875em' }}>
    {pending && (account.browserApproval ? <p role="status">{t('accountBrowserInstructions')}</p>
      : <p><span>{t('accountGatewayCode')} </span><strong style={{ userSelect: 'text' }}>{account.code}</strong></p>)}
    {ready && <p role="status">{t('accountGatewayAuthorized')}</p>}
    {!busy && (failed || account.gateway === 'error') && <p role="alert">{t('accountGatewayRetryError')}</p>}
    {!busy && !failed && account.gateway === 'unavailable' && <p role="status">{t('accountGatewayUnavailable')}</p>}
    {(!ready || failed) && <button type="button" disabled={busy} onClick={() => void run(action)}
      style={{ padding: '6px 12px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, color: 'inherit', background: 'transparent' }}>
      {busy ? t('accountBusy') : label}
    </button>}
  </div>
}

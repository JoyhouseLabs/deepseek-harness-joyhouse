import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  JoyHouseGatewayBridgeError,
  requestJoyHouseGateway,
  type JoyHouseGatewayMethod,
  type JoyHouseGatewayStatus,
} from './gateway-bridge.ts'
import type { JoyHouseKey } from './locales.ts'

export interface JoyHouseGatewayInjected {
  t: (key: JoyHouseKey) => string
}

export type JoyHouseGatewayOnboardingProps =
  PropsRuntime<'settings.onboarding'> & InjectFace<JoyHouseGatewayInjected>

type ViewState =
  | { kind: 'loading' }
  | { kind: 'ready'; status: JoyHouseGatewayStatus }
  | { kind: 'error'; message: string }

const featureGrid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 10,
  marginTop: 24,
}

const actionButton: CSSProperties = {
  minHeight: 42,
  padding: '0 18px',
  border: 0,
  borderRadius: 12,
  color: '#06211f',
  background: 'linear-gradient(135deg, #7ee7ca, #79bff7)',
  boxShadow: '0 10px 26px rgba(60, 200, 170, .18)',
  cursor: 'pointer',
  font: 'inherit',
  fontSize: 14,
  fontWeight: 700,
}

/** JoyHouse subscription onboarding, ordered before the official key prompt. */
export function JoyHouseGatewayOnboarding({ complete, t }: JoyHouseGatewayOnboardingProps): ReactNode {
  const [view, setView] = useState<ViewState>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const polling = useRef(false)

  async function run(method: JoyHouseGatewayMethod): Promise<void> {
    if (polling.current) return
    polling.current = true
    if (method !== 'status') setBusy(true)
    try {
      const status = await requestJoyHouseGateway(method)
      setView({ kind: 'ready', status })
    } catch (error) {
      if (error instanceof JoyHouseGatewayBridgeError
        && error.code === 'DESKTOP_BRIDGE_UNAVAILABLE') {
        complete()
        return
      }
      setView({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      polling.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    void run('status')
  }, [])

  useEffect(() => {
    if (view.kind !== 'ready' || view.status.phase !== 'pending') return
    const timer = window.setInterval(() => { void run('sync') }, 3_000)
    return () => { window.clearInterval(timer) }
  }, [view.kind, view.kind === 'ready' ? view.status.phase : undefined])

  useEffect(() => {
    if (view.kind !== 'ready' || view.status.phase !== 'active') return
    const timer = window.setTimeout(complete, 350)
    return () => { window.clearTimeout(timer) }
  }, [complete, view])

  useEffect(() => {
    if (view.kind !== 'loading') titleRef.current?.focus()
  }, [view.kind])

  if (view.kind === 'loading') return null

  const phase = view.kind === 'ready' ? view.status.phase : 'error'
  const primary = phase === 'needs-checkout'
    ? { label: busy ? t('gatewaySubscribing') : t('gatewaySubscribe'), method: 'checkout' as const }
    : phase === 'pending'
      ? { label: busy ? t('gatewayChecking') : t('gatewayCheck'), method: 'sync' as const }
      : { label: t('gatewayRetry'), method: 'status' as const }

  const statusTitle = phase === 'pending'
    ? t('gatewayPendingTitle')
    : phase === 'configuration-required'
      ? t('gatewayConfiguredTitle')
      : phase === 'active'
        ? t('gatewayActivated')
        : view.kind === 'error' ? t('gatewayErrorTitle') : undefined

  const statusBody = phase === 'pending'
    ? t('gatewayPendingBody')
    : phase === 'configuration-required'
      ? t('gatewayConfiguredBody')
      : view.kind === 'error' ? view.message : undefined

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        zIndex: 2000,
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        background: 'rgba(3, 10, 16, .74)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div style={{
        width: 'min(700px, calc(100vw - 32px))',
        maxHeight: 'calc(100vh - 32px)',
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: 'clamp(24px, 5vw, 40px)',
        border: '1px solid rgba(126, 231, 202, .2)',
        borderRadius: 20,
        color: '#edf9f7',
        background: 'radial-gradient(circle at 85% 0%, rgba(75, 205, 176, .16), transparent 34%), linear-gradient(145deg, #102d32, #081923 58%, #0c1422)',
      }} role="dialog" aria-modal="true" aria-labelledby="joyhouse-gateway-title">
        <p style={{ margin: '0 0 12px', color: '#7ee7ca', fontSize: 11, fontWeight: 800, letterSpacing: '.15em' }}>
          {t('gatewayEyebrow')}
        </p>
        <h2 id="joyhouse-gateway-title" ref={titleRef} tabIndex={-1} style={{ margin: 0, outline: 0, fontSize: 'clamp(25px, 4vw, 36px)', lineHeight: 1.12, letterSpacing: '-.03em' }}>
          {t('gatewayTitle')}
        </h2>
        <p style={{ maxWidth: 580, margin: '16px 0 0', color: '#a7bfbc', fontSize: 15, lineHeight: 1.7 }}>
          {t('gatewayIntro')}
        </p>

        <div style={featureGrid}>
          {([
            ['gatewayModel', 'gatewayModelDetail'],
            ['gatewayBilling', 'gatewayBillingDetail'],
            ['gatewayLocal', 'gatewayLocalDetail'],
          ] as const).map(([title, detail]) => (
            <div key={title} style={{ padding: 15, border: '1px solid rgba(255,255,255,.08)', borderRadius: 14, background: 'rgba(255,255,255,.04)' }}>
              <strong style={{ display: 'block', fontSize: 13 }}>{t(title)}</strong>
              <span style={{ display: 'block', marginTop: 7, color: '#8fa9a6', fontSize: 12, lineHeight: 1.5 }}>{t(detail)}</span>
            </div>
          ))}
        </div>

        {statusTitle !== undefined && (
          <div style={{ marginTop: 18, padding: 14, border: `1px solid ${phase === 'error' || phase === 'configuration-required' ? 'rgba(255, 140, 140, .28)' : 'rgba(126, 231, 202, .16)'}`, borderRadius: 12, background: 'rgba(0,0,0,.16)' }}>
            <strong style={{ display: 'block', color: phase === 'error' || phase === 'configuration-required' ? '#ffb0aa' : '#b9f3e3', fontSize: 13 }}>{statusTitle}</strong>
            {statusBody !== undefined && <span style={{ display: 'block', marginTop: 6, color: '#9bb2af', fontSize: 12, lineHeight: 1.55 }}>{statusBody}</span>}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 22 }}>
          <button type="button" onClick={complete} style={{ minHeight: 40, padding: '0 4px', border: 0, color: '#93aaa7', background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>
            {t('gatewayFallback')}
          </button>
          {phase !== 'active' && (
            <button type="button" disabled={busy} onClick={() => { void run(primary.method) }} style={{ ...actionButton, opacity: busy ? .62 : 1, cursor: busy ? 'wait' : 'pointer' }}>
              {primary.label}
            </button>
          )}
        </div>
        <p style={{ margin: '18px 0 0', color: '#708b87', fontSize: 11, lineHeight: 1.5 }}>
          {t('gatewayPrivate')}
        </p>
      </div>
    </div>
  )
}

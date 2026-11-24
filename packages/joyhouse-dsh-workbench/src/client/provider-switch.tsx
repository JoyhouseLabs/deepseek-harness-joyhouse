import { useId, useState, useSyncExternalStore } from 'react'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ProviderCardExtrasOwnerProps } from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { accountProvider, providerEnabledField, type ModelAvailability } from '../model-availability.ts'
import type { JoyHouseKey } from './locales.ts'
import { GatewayAuthorization } from './gateway-authorization.tsx'
import { hasJoyHouseDesktopHost } from './account-bridge.ts'
import { product } from './product.ts'

export interface ProviderSwitchServices {
  form: ConfigForm<ModelAvailability>
  t: (key: JoyHouseKey) => string
}

export function ProviderCardSwitch({ provider, configured, form, t }: ProviderCardExtrasOwnerProps & ProviderSwitchServices) {
  return <>
    {configured && <ProviderSwitch id={provider.provider} name={provider.displayName} form={form} t={t} />}
    {product.edition === 'life' && provider.provider === 'joyhouse' && hasJoyHouseDesktopHost() && <GatewayAuthorization t={t} />}
  </>
}

// Harness hides the account card when it offers no models. Keep its switch
// reachable here while it is disabled, including after a restart.
export function DisabledAccountSwitch({ form, t }: ProviderSwitchServices) {
  const state = useAvailability(form)
  if (state.value?.providerEnabled?.[accountProvider] !== false) return null
  return <ProviderSwitch id={accountProvider} name={t('deepSeekAccount')} form={form} t={t} />
}

function useAvailability(form: ConfigForm<ModelAvailability>) {
  return useSyncExternalStore(listener => form.subscribe(listener), () => form.getSnapshot())
}

function ProviderSwitch({ id, name, form, t }: ProviderSwitchServices & { id: string; name: string }) {
  const state = useAvailability(form)
  const inputId = useId()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  if (state.status !== 'ready') return null
  const enabled = state.value?.providerEnabled?.[id] !== false

  async function save(checked: boolean) {
    setSaving(true)
    setFailed(false)
    try {
      const saved = await form.mutate([{ op: 'set', path: [providerEnabledField, id], value: checked }])
      setFailed(!saved)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ marginBlockStart: '8px', fontSize: '0.875em' }}>
      <label htmlFor={inputId} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        <input id={inputId} type="checkbox" role="switch" checked={enabled}
          aria-label={`${t('providerEnabled')} · ${name}`}
          disabled={saving || !state.writable} onChange={event => { void save(event.currentTarget.checked) }} />
        <span>{id === accountProvider ? `${name} · ` : ''}{t('providerEnabled')}</span>
      </label>
      {failed && <div role="alert">{t('providerChangeFailed')}</div>}
    </div>
  )
}

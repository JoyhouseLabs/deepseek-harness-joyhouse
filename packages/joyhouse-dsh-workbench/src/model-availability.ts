export const modelSettingsNamespace = 'joyhouse-model-availability'
export const providerEnabledField = 'providerEnabled'
export const accountProvider = 'deepseek-account'

export interface ModelAvailability {
  readonly providerEnabled?: Readonly<Record<string, boolean>>
}

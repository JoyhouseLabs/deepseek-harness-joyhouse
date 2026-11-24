import type { Context, Volatile } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmError, type ConfigureCall, type LlmCallConfig } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { providerEnabledField } from './model-availability.ts'

interface Config {
  providerEnabled: Volatile<Record<string, boolean>>
}

/** The official registry, with per-profile availability applied to selection and dispatch. */
export default class DesktopLlmRuntime extends LlmRuntime {
  static Config: z<{ providerEnabled?: Record<string, boolean> | null }, Config> = z.object({
    [providerEnabledField]: z.dict(z.boolean()).default({}).volatile(),
  })

  constructor(ctx: Context, private readonly config: Config) {
    super(ctx)
    ctx.inject(['settings'], (scope) => {
      scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    })
    const isEnabled = (provider: string) => this.isEnabled(provider)
    ctx.on('llm/stream', async function* (options, next) {
      if (isEnabled(options.provider)) {
        yield* next()
        return
      }
      const failure = disabledProvider(options.provider).failure
      yield { type: 'finish', reason: { kind: 'error', failure } }
    })
  }

  private isEnabled(provider: string): boolean {
    return this.config.providerEnabled.get()[provider] !== false
  }

  override async listModels(provider: string) {
    if (!this.isEnabled(provider)) return []
    const models = await super.listModels(provider)
    return this.isEnabled(provider) ? models : []
  }

  override async prepareCall(config: LlmCallConfig, signal?: AbortSignal, configure?: ConfigureCall) {
    signal?.throwIfAborted()
    if (!this.isEnabled(config.provider)) throw disabledProvider(config.provider)
    return super.prepareCall(config, signal, configure)
  }
}

function disabledProvider(provider: string): LlmError {
  return new LlmError(`Provider "${provider}" is disabled. Select another model or enable this provider in Settings → Models.`, 'NO_ADAPTER')
}

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  checkForUpdate: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => vi.fn()) }))
vi.mock('@hairy/react-lib', () => ({ emitter: { emit: vi.fn() } }))
vi.mock('i18next', () => ({ default: { t: (key: string) => key } }))
vi.mock('../src/config/client', () => ({ queryClient: { invalidateQueries: vi.fn() } }))
vi.mock('../src/store/modules/harness-updater', () => ({
  harnessUpdater: { checkForUpdate: mocks.checkForUpdate },
}))
// 保留真实 boot 动作；用普通状态对象隔离响应式框架和 iframe 定时器。
vi.mock('valtio-define', () => ({
  defineStore: (definition: { state: () => object, actions: object }) => ({
    ...definition.state(), ...definition.actions, $subscribe: vi.fn(),
  }),
}))

import { harness } from '../src/store/modules/harness/store'

describe('desktop boot runtime upgrade', () => {
  let installed: boolean
  let ready: boolean
  let installError: string | undefined
  let sequence: string[]

  beforeEach(() => {
    vi.clearAllMocks()
    installed = true
    ready = false
    installError = undefined
    sequence = []
    harness.launchAndWait = vi.fn(async () => { sequence.push('launch') })
    mocks.invoke.mockImplementation(async (command: string) => {
      sequence.push(command)
      switch (command) {
        case 'get_runtime_info': return { service_url: 'http://127.0.0.1:3081' }
        case 'get_app_config': return { installed }
        case 'runtime_ready': return ready
        case 'install_dependencies':
          if (installError) throw installError
          return !ready
        case 'get_preinstall_pending': return false
        case 'read_service_logs': return ''
        default: throw new Error(`Unexpected command: ${command}`)
      }
    })
  })

  it('upgrades an old runtime even when installed is already true, before launch', async () => {
    await harness.boot()
    expect(sequence).toEqual([
      'get_runtime_info', 'get_app_config', 'runtime_ready',
      'install_dependencies', 'get_preinstall_pending', 'launch',
    ])
  })

  it('launches a matching runtime without installing', async () => {
    ready = true
    await harness.boot()
    expect(sequence).not.toContain('install_dependencies')
    expect(harness.launchAndWait).toHaveBeenCalledOnce()
  })

  it('heals a missing installation record without showing download UI', async () => {
    installed = false
    ready = true
    await harness.boot()
    expect(sequence).toContain('install_dependencies')
    expect(harness.status).toBe('ready')
    expect(harness.launchAndWait).toHaveBeenCalledOnce()
  })

  it('does not launch after a failed upgrade and allows retry', async () => {
    installError = 'DOWNLOAD_FAILED: offline'
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await harness.boot()
      expect(harness.launchAndWait).not.toHaveBeenCalled()
      expect(harness.status).toBe('error')
      expect(harness.errorMsg).toContain(installError)
      installError = undefined
      await harness.boot()
      expect(harness.launchAndWait).toHaveBeenCalledOnce()
    }
    finally {
      errorLog.mockRestore()
    }
  })
})

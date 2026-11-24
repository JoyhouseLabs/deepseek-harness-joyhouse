import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('i18next', () => ({ default: { t: (key: string) => key } }))
import { authenticatedIframeUrl } from '../src/utils/harness-url'

describe('Harness browser authentication', () => {
  const service_url = 'http://127.0.0.1:3083'
  afterEach(() => vi.unstubAllGlobals())

  it('preserves the current launch token and uses the current service port', () => {
    const url = new URL(authenticatedIframeUrl({ service_url, launch_url: `${service_url}/?token=fresh` }))
    expect(url.searchParams.get('token')).toBe('fresh')
    expect(url.searchParams.has('t')).toBe(true)
    expect(url.origin).toBe(service_url)
  })

  it('refuses missing, foreign and stale authentication URLs without exposing tokens', () => {
    for (const launch_url of [undefined, null, service_url, `${service_url}/?token=`,
      'http://127.0.0.1:3081/?token=stale', 'https://example.com/?token=secret',
      `${service_url}/?token=secret&token=other`]) {
      expect(() => authenticatedIframeUrl({ service_url, launch_url })).toThrow('errors.harness_auth_not_ready')
    }
  })

  it('keeps the developer shell on the same site as the Strict Harness cookie', () => {
    const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'))
    const product = JSON.parse(readFileSync(new URL('../../../desktop.product.json', import.meta.url), 'utf8'))
    const outer = new URL(config.build.devUrl)
    const inner = new URL(service_url)
    expect([outer.protocol, outer.hostname]).toEqual([inner.protocol, inner.hostname])
    expect(config.app.security.devCsp).toContain(`ws://127.0.0.1:${product.hmrPort}`)
  })

  it('uses the exact localhost alias only in the packaged macOS shell', () => {
    const launch_url = 'http://localhost:3083/?token=fresh'
    vi.stubGlobal('location', { protocol: 'tauri:', hostname: 'localhost', port: '', origin: 'null' })
    expect(new URL(authenticatedIframeUrl({ service_url, launch_url })).origin).toBe('http://localhost:3083')
    for (const url of [launch_url.replace('3083', '3081'), launch_url.replace('localhost', 'other.localhost'), launch_url.replace('http:', 'https:')]) {
      expect(() => authenticatedIframeUrl({ service_url, launch_url: url })).toThrow('errors.harness_auth_not_ready')
    }
    vi.stubGlobal('location', { protocol: 'http:', hostname: '127.0.0.1', port: '1520', origin: 'http://127.0.0.1:1520' })
    expect(() => authenticatedIframeUrl({ service_url, launch_url })).toThrow('errors.harness_auth_not_ready')
  })
})

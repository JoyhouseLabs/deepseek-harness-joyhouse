import { afterEach, describe, expect, it, vi } from 'vitest'
import { authenticatedIframeUrl } from './harness-url'

const service_url = 'http://127.0.0.1:3184'
const alias = 'http://harness.tauri.localhost:3184/?token=fixture_token'

afterEach(() => vi.unstubAllGlobals())

describe('authenticated Harness iframe URL', () => {
  it('accepts the live service origin from the development shell', () => {
    vi.stubGlobal('location', { origin: 'http://127.0.0.1:1520' })
    const url = new URL(authenticatedIframeUrl({ service_url, launch_url: `${service_url}/?token=fixture_token` }))
    expect(url.origin).toBe(service_url)
    expect(url.searchParams.get('token')).toBe('fixture_token')
    expect(url.searchParams.has('t')).toBe(true)
  })

  it('accepts the exact Windows packaged host on the current service port', () => {
    vi.stubGlobal('location', { origin: 'http://tauri.localhost' })
    expect(new URL(authenticatedIframeUrl({ service_url, launch_url: alias })).host)
      .toBe('harness.tauri.localhost:3184')
    for (const target of [
      alias.replace('3184', '3185'),
      alias.replace('harness.tauri.localhost', 'tauri.localhost'),
      alias.replace('harness.tauri.localhost', 'other.tauri.localhost'),
      alias.replace('http:', 'https:'),
      alias.replace('/?token', '/api?token'),
    ]) {
      expect(() => authenticatedIframeUrl({ service_url, launch_url: target })).toThrow()
    }
  })

  it('rejects the Windows alias from any other shell origin', () => {
    vi.stubGlobal('location', { origin: 'http://127.0.0.1:1520' })
    expect(() => authenticatedIframeUrl({ service_url, launch_url: alias })).toThrow()
  })
})

import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const packageRoot = new URL('packages/joyhouse-dsh-workbench/', root)
const clientUrl = new URL('lib/client.js', packageRoot)

for (const path of [
  'lib/index.js',
  'lib/invariant.js',
  'lib/client.js',
  'lib/types/index.d.ts',
  'lib/types/invariant.d.ts',
  'lib/types/client/index.d.ts',
]) {
  await access(new URL(path, packageRoot))
}

const clientSource = await readFile(clientUrl, 'utf8')
assert.match(clientSource, /^window\.__ModuleLoader__\.load\(/)
assert.match(clientSource, /id: "@joyhouse\/dsh-workbench"/)
assert.match(clientSource, /require\("react"\)/)
assert.doesNotMatch(clientSource, /^import /m, 'the client artifact must be a loader factory, not an ESM application')

let registration
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      registration = value
    },
  },
}

try {
  await import(`${clientUrl.href}?smoke=${Date.now()}`)
} finally {
  delete globalThis.window
}

assert.equal(registration.id, '@joyhouse/dsh-workbench')
const clientExports = registration.factory((id) => {
  if (id === 'react') return { useState: () => [false, () => {}] }
  if (id === 'react/jsx-runtime') return { Fragment: Symbol('Fragment'), jsx: () => null, jsxs: () => null }
  throw new Error(`unexpected client external during smoke: ${id}`)
})

assert.deepEqual(clientExports.inject, ['slots'])
let slot
clientExports.apply({
  slots: {
    inject(name, install) {
      assert.equal(name, 'sidebar.footer.action')
      install()
    },
    register(options, component) {
      slot = { options, component }
      return () => {}
    },
  },
})

assert.equal(slot.options.name, 'sidebar.footer.action')
assert.equal(slot.options.id, 'joyhouse-workbench')
assert.equal(typeof slot.component, 'function')

const host = await import(new URL('lib/index.js', packageRoot))
assert.equal(host.name, 'joyhouse-workbench')
assert.equal(host.apply(), undefined)

console.log('artifacts verified: Host entry, declarations, and DSH Client factory are loadable')

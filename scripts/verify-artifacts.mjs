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
  if (id === 'react') return {
    useEffect: () => {},
    useId: () => 'fixture-id',
    useRef: value => ({ current: value }),
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
  }
  if (id === 'react/jsx-runtime') return { Fragment: Symbol('Fragment'), jsx: () => null, jsxs: () => null }
  throw new Error(`unexpected client external during smoke: ${id}`)
})

assert.deepEqual(clientExports.inject, ['slots', 'locale'])
const slots = []
clientExports.apply({
  effect(install) {
    install()
  },
  locale: {
    register() {
      return () => {}
    },
    bind() {
      return key => key
    },
  },
  slots: {
    inject(name, install) {
      install()
    },
    register(options, component) {
      slots.push({ options, component })
      return () => {}
    },
  },
})

assert.deepEqual(slots.map(slot => slot.options.id), ['joyhouse-gateway', 'joyhouse-workbench', undefined, undefined])
assert.equal(slots[0].options.name, 'settings.section')
assert.equal(slots[0].options.order, 20)
assert.equal(typeof slots[0].component, 'function')
assert.equal(slots[1].options.name, 'sidebar.footer.action')
assert.equal(typeof slots[1].component, 'function')
assert.deepEqual(slots.slice(2).map(slot => slot.options.name), ['sidebar.brand.mark', 'sidebar.brand.name'])
assert.ok(slots.slice(2).every(slot => slot.options.priority < 0))

const host = await import(new URL('lib/index.js', packageRoot))
assert.equal(host.name, 'joyhouse-workbench')
assert.equal(host.apply(), undefined)

console.log('artifacts verified: Host entry, declarations, and DSH Client factory are loadable')

// The personal library is a separately loaded DSH plugin, not code imported by Workbench.
const libraryUrl = new URL('packages/joyhouse-dsh-knowledge/lib/client.js', root)
let libraryRegistration
globalThis.window = { __ModuleLoader__: { load(value) { libraryRegistration = value } } }
try { await import(`${libraryUrl.href}?smoke=${Date.now()}`) }
finally { delete globalThis.window }
assert.equal(libraryRegistration.id, '@joyhouse/dsh-knowledge')
const libraryExports = libraryRegistration.factory(id => {
  if (id === 'react') return {
    useEffect: () => {}, useId: () => 'library', useRef: value => ({ current: value }),
    useState: value => [value, () => {}],
  }
  if (id === 'react/jsx-runtime') return { Fragment: Symbol('Fragment'), jsx: () => null, jsxs: () => null }
  throw new Error(`unexpected library dependency: ${id}`)
})
const librarySlots = []
libraryExports.apply({
  effect: install => install(),
  locale: { register: () => () => {}, bind: () => key => key },
  slots: { inject: (_name, install) => install(), register: (options, component) => { librarySlots.push({ options, component }); return () => {} } },
})
assert.deepEqual(librarySlots.map(slot => slot.options.id), ['joyhouse-knowledge'])
assert.equal(librarySlots[0].options.name, 'sidebar.footer.action')
assert.equal(librarySlots[0].options.order, -9)
assert.doesNotMatch(clientSource, /joyhouse:\/\/vault\/request/, 'Workbench must not bundle the vault implementation')
console.log('independent library plugin verified')

const creatorUrl = new URL('packages/joyhouse-dsh-creator/lib/client.js', root)
let creatorRegistration
globalThis.window = { __ModuleLoader__: { load(value) { creatorRegistration = value } } }
try { await import(`${creatorUrl.href}?smoke=${Date.now()}`) }
finally { delete globalThis.window }
assert.equal(creatorRegistration.id, '@joyhouse/dsh-creator')
const creatorExports = creatorRegistration.factory(id => {
  if (id === 'react') return { useEffect: () => {}, useRef: value => ({ current: value }), useState: value => [value, () => {}] }
  if (id === 'react/jsx-runtime') return { Fragment: Symbol('Fragment'), jsx: () => null, jsxs: () => null }
  throw new Error(`unexpected creator client dependency: ${id}`)
})
const creatorSlots=[]
creatorExports.apply({
  effect: install => install(),
  locale: { register: () => () => {}, bind: () => key => key },
  get: name => name === 'connection' ? { rpc: { call: async()=>({ok:true,value:null}) } } : undefined,
  slots: { inject: (_name, install) => install(), register: (options, component) => { creatorSlots.push({options, component}); return ()=>{} } },
})
assert.deepEqual(creatorExports.inject, ['slots','locale','connection'])
assert.equal(creatorSlots.length,1)
assert.equal(creatorSlots[0].options.id,'joyhouse-creator')
assert.equal(creatorSlots[0].options.name,'sidebar.footer.action')
assert.equal(creatorSlots[0].options.order,-8)
assert.equal(typeof creatorSlots[0].component,'function')
console.log('creator plugin verified: independent loader factory and sidebar slot')

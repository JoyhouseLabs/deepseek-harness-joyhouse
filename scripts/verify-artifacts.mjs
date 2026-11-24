import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { access, readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const packageRoot = new URL('packages/joyhouse-dsh-workbench/', root)
const clientUrl = new URL('lib/client.js', packageRoot)

for (const path of [
  'lib/index.js',
  'lib/client.js',
  'lib/types/index.d.ts',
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
  if (id === 'react-dom') return { createPortal: () => null }
  throw new Error(`unexpected client external during smoke: ${id}`)
})

assert.deepEqual(clientExports.inject, ['slots', 'locale', 'layout', 'configForms'])
const services = new Map()
const slots = []
let activePanelId = null
const panelListeners = new Set()
const selectPanel = id => { activePanelId = id; for (const listener of panelListeners) listener() }
clientExports.apply({
  configForms: { get(namespace) { assert.equal(namespace, 'joyhouse-model-availability'); return {} } },
  layout: {
    selectPanel,
    panelInfo: {
      getSnapshot: () => ({ activePanelId }),
      subscribe: listener => { panelListeners.add(listener); return () => panelListeners.delete(listener) },
    },
  },
  provide: (name, value) => services.set(name, value),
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

assert.deepEqual(slots.splice(0, 4).map(({ options }) => [options.name, options.key]),
  ['llm-pi-ai', 'llm-deepseek', 'llm-deepseek-account'].map(key => ['settings.models.provider-card', key])
    .concat([['settings.models.footer', undefined]]))
const main = slots.shift()
assert.equal(main.options.name, 'main')
assert.equal(main.options.key, 'joyhouse-workspaces')
assert.equal(typeof main.component, 'function')
assert.deepEqual(slots.slice(0, 3).map(slot => slot.options.id), ['joyhouse-workspaces', 'workbench', 'joyhouse-workbench'])
assert.equal(slots[0].options.name, 'shell.overlay')
assert.deepEqual(slots[0].options.children, { 'joyhouse.workspace': { kind: 'list', scope: 'root' } })
assert.equal(slots[1].options.name, 'joyhouse.workspace')
assert.equal(typeof services.get('joyhouseNavigation')?.open, 'function')
assert.equal(slots[2].options.name, 'sidebar.footer.action')
assert.ok(slots.every(slot => typeof slot.component === 'function'))
assert.deepEqual(slots.slice(3).map(slot => slot.options.name), ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.brand.mark'])
assert.equal(slots.at(-1).options.locale, 'joyhouse.workbench')
assert.ok(slots.slice(3).every(slot => slot.options.priority < 0))
assert.ok(slots.every(slot => !['root', 'sidebar', 'conversation', 'details'].includes(slot.options.name)), 'native feature slots must not be replaced')

const navigation = services.get('joyhouseNavigation')
navigation.open('creator')
assert.equal(activePanelId, 'joyhouse-workspaces')
navigation.toggleFocus()
selectPanel('another-plugin')
assert.equal(activePanelId, 'another-plugin', 'native navigation must not be redirected to chat')
assert.equal(navigation.getSnapshot().active, null)
assert.equal(navigation.getSnapshot().focused, false)
navigation.open('knowledge')
navigation.chat()
assert.equal(activePanelId, null)
assert.deepEqual(navigation.getSnapshot().visited, ['creator', 'knowledge'])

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
  if (id === 'react-dom') return { createPortal: () => null }
  throw new Error(`unexpected library dependency: ${id}`)
})
const librarySlots = []
libraryExports.apply({
  inject: names => assert.deepEqual(names, ['remote.speech']),
  get: name => name === 'connection' ? { rpc: { call: async () => ({ ok: true, value: { desktopBridge: false } }) } } : undefined,
  layout: { selectPanel, panelInfo: { getSnapshot: () => ({ activePanelId }), subscribe: listener => { panelListeners.add(listener); return () => panelListeners.delete(listener) } } },
  effect: install => install(),
  locale: { register: () => () => {}, bind: () => key => key },
  slots: { inject: (_name, install) => install(), register: (options, component) => { librarySlots.push({ options, component }); return () => {} } },
})
assert.deepEqual(librarySlots.map(slot => slot.options.name), ['main', 'sidebar.footer.action', 'shell.overlay'])
assert.equal(librarySlots[0].options.key, 'joyhouse-library')
assert.equal(librarySlots[1].options.order, -9)
assert.equal(librarySlots[2].options.id, 'joyhouse-library')
assert.equal(librarySlots[1].options.locale, 'joyhouse.knowledge')
assert.equal(librarySlots[2].options.locale, 'joyhouse.knowledge')
assert.deepEqual(libraryExports.inject, ['slots', 'locale', 'layout', 'connection'])
assert.doesNotMatch(clientSource, /joyhouse:\/\/vault\/request/, 'Workbench must not bundle the vault implementation')
console.log('independent library plugin verified')

const creatorUrl = new URL('packages/joyhouse-dsh-creator/lib/client.js', root)
let creatorRegistration
globalThis.window = { __ModuleLoader__: { load(value) { creatorRegistration = value } } }
try { await import(`${creatorUrl.href}?smoke=${Date.now()}`) }
finally { delete globalThis.window }
assert.equal(creatorRegistration.id, '@joyhouse/dsh-creator')
// Use the plugin's pinned React runtime: a partial hook mock cannot validate
// module-level APIs such as createContext used by the compiled client factory.
const requireCreator = createRequire(new URL('packages/joyhouse-dsh-creator/package.json', root))
const creatorExports = creatorRegistration.factory(id => {
  if (id === 'react' || id === 'react/jsx-runtime') return requireCreator(id)
  throw new Error(`unexpected creator client dependency: ${id}`)
})
const creatorSlots=[]
creatorExports.apply({
  effect: install => install(),
  locale: { register: () => () => {}, bind: () => key => key },
  get: name => name === 'connection' ? { rpc: { call: async()=>({ok:true,value:null}) } } : services.get(name),
  slots: { inject: (_name, install) => install(), register: (options, component) => { creatorSlots.push({options, component}); return ()=>{} } },
})
assert.deepEqual(creatorExports.inject, ['slots','locale','connection','joyhouseNavigation'])
assert.equal(creatorSlots.length,3)
assert.equal(creatorSlots[2].options.name,'settings.section')
assert.equal(creatorSlots[2].options.id,'joyhouse-creator-media')
assert.equal(creatorSlots[1].options.name,'joyhouse.workspace')
assert.equal(creatorSlots[0].options.id,'joyhouse-creator')
assert.equal(creatorSlots[0].options.name,'sidebar.footer.action')
assert.equal(creatorSlots[0].options.order,-8)
assert.equal(typeof creatorSlots[0].component,'function')
console.log('creator plugin verified: independent loader factory and sidebar slot')

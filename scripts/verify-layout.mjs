import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

async function text(path) {
  return readFile(new URL(path, root), 'utf8')
}

async function json(path) {
  return JSON.parse(await text(path))
}

const rootManifest = await json('package.json')
const pluginManifest = await json('packages/joyhouse-dsh-workbench/package.json')
const metadata = await json('upstream.json')
const gitmodules = await text('.gitmodules')
const workspace = await text('pnpm-workspace.yaml')
const packagePatch = await text('packages/joyhouse-dsh-workbench/cordis.patch.yml')
const integrationPatch = await text('integration/cordis.patch.yml')
const profileManifest = await json('integration/profile.manifest.json')
const packageTsconfig = await text('packages/joyhouse-dsh-workbench/tsconfig.json')
const packageBuild = await text('packages/joyhouse-dsh-workbench/tsdown.config.ts')
const desktopManifest = await json('apps/desktop/package.json')
const desktopInstructions = await text('apps/desktop/AGENTS.md')

assert.equal(rootManifest.private, true, 'the product workspace must remain private')
assert.equal(rootManifest.packageManager, 'pnpm@10.28.2')
assert.equal(desktopManifest.name, '@joyhouse/desktop')
assert.equal(desktopManifest.packageManager, undefined, 'the desktop must inherit the root package manager')
assert.deepEqual(
  workspace.match(/^  - (.+)$/gm),
  ['  - packages/*', '  - apps/desktop'],
  'only product packages and the desktop application belong to the outer workspace',
)
assert.doesNotMatch(workspace, /upstream|deepseek-harness/, 'the upstream pnpm workspace must remain isolated')

assert.equal(metadata.source.path, 'upstream/deepseek-harness')
assert.match(gitmodules, /path = upstream\/deepseek-harness/)
assert.match(gitmodules, /url = https:\/\/github\.com\/deepseek-ai\/deepseek-harness\.git/)

assert.equal(pluginManifest.name, metadata.product.plugin)
assert.equal(pluginManifest.version, metadata.product.version)
assert.equal(pluginManifest.dsh.client.platform, 'web')
assert.equal(pluginManifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(pluginManifest.exports['./client'].default, './lib/client.js')
assert.equal(pluginManifest.exports['./invariant'].default, './lib/invariant.js')
assert.ok(pluginManifest.files.includes('cordis.patch.yml'))
assert.equal(profileManifest.dependencies[pluginManifest.name], pluginManifest.version)
assert.deepEqual(profileManifest.dsh.profile.bundles, [
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
  pluginManifest.name,
])

for (const patch of [packagePatch, integrationPatch]) {
  assert.match(patch, /- insert:/, 'JoyHouse composition must be additive during P0')
  assert.match(patch, /name: '@joyhouse\/dsh-workbench'/)
  assert.doesNotMatch(patch, /disabled:/, 'P0 must not disable official UI rows')
}

for (const standaloneConfig of [packageTsconfig, packageBuild]) {
  assert.doesNotMatch(
    standaloneConfig,
    /\.\.\/.*deepseek-harness/,
    'the product package must build from published dependencies, not upstream workspace files',
  )
}

assert.match(desktopInstructions, /Tauri 2/)

console.log('layout verified: product workspace, plugin faces, and upstream boundary are isolated')

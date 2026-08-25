import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

async function json(path) {
  return JSON.parse(await readFile(new URL(path, root), 'utf8'))
}

const [product, upstream, plugin, profile] = await Promise.all([
  json('apps/desktop/src-tauri/resources/joyhouse/product-manifest.json'),
  json('upstream.json'),
  json('packages/joyhouse-dsh-workbench/package.json'),
  json('integration/profile.manifest.json'),
])

assert.equal(product.schemaVersion, 1)
assert.equal(product.source.repository, upstream.repository)
assert.equal(product.source.commit, upstream.source.commit)
assert.equal(product.source.version, upstream.source.version)
assert.deepEqual(product.runtime, upstream.runtime)
assert.equal(product.plugin.package, plugin.name)
assert.equal(product.plugin.version, plugin.version)
assert.equal(product.profile.id, 'joyhouse')
assert.equal(product.profile.name, 'JoyHouse')
assert.equal(product.profile.package, profile.name)
assert.deepEqual(product.profile.bundles, profile.dsh.profile.bundles)
assert.match(product.plugin.sha256, /^[0-9a-f]{64}$/)

const artifact = await readFile(
  new URL(`apps/desktop/src-tauri/resources/joyhouse/${product.plugin.artifact}`, root),
)
const actualSha256 = createHash('sha256').update(artifact).digest('hex')
assert.equal(actualSha256, product.plugin.sha256)

console.log(
  `product resources verified: ${product.runtime.package}@${product.runtime.version} + ${product.plugin.package}@${product.plugin.version}`,
)

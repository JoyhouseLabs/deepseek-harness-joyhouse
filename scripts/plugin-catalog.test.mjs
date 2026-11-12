import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildCatalog, buildOfficialIndex, knowledgeRelease } from '../services/plugin-catalog/catalog.ts'
import { createCatalogHandler } from '../services/plugin-catalog/handler.ts'
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

function fixture() {
  const bytes = Buffer.from('synthetic artifact; never installed')
  const release = structuredClone(knowledgeRelease)
  release.artifact.sha256 = createHash('sha256').update(bytes).digest('hex')
  release.artifact.bytes = bytes.length
  const manifest = { name: release.name, version: release.version, license: 'MIT', main: 'lib/index.js',
    dsh: { bundle: { patch: './cordis.patch.yml' } }, peerDependencies: { '@deepseek-ai/dsh-client-locale': '0.2.2-rc.1' } }
  const files = ['package/lib/index.js', 'package/cordis.patch.yml']
  return { bytes, release, manifest, files }
}

test('verified download has bilingual metadata and cannot masquerade as an automatic installation', () => {
  const f = fixture(); const catalog = buildCatalog(f.release, f.bytes, f.manifest, f.files)
  assert.equal(catalog.plugins[0].installation.automatic, false)
  assert.equal(catalog.plugins[0].artifact.verification, 'sha256-verified')
  assert.ok(catalog.plugins[0].title['zh-cn'])
  assert.deepEqual(catalog, buildCatalog(f.release, f.bytes, f.manifest, f.files))
})

test('tampering, private/unbuilt bundles, wrong versions and unqualified runtimes fail closed', () => {
  const f = fixture()
  assert.throws(() => buildCatalog(f.release, Buffer.from('tampered'), f.manifest, f.files), /ARTIFACT_MISMATCH/)
  for (const patch of [{ private: true }, { private: 'false' }, { version: '9.0.0' }, { main: '../evil.js' },
    { peerDependencies: { '@deepseek-ai/dsh-client-locale': '*' } }, { dsh: {} }])
    assert.throws(() => buildCatalog(f.release, f.bytes, { ...f.manifest, ...patch }, f.files))
  assert.throws(() => buildCatalog(f.release, f.bytes, f.manifest, []), /NOT_BUILT_BUNDLE/)
  for (const url of ['http://example.org/package.tgz', 'https://user:secret@example.org/package.tgz', 'https://example.org/file?token=secret']) {
    const release = structuredClone(f.release); release.artifact.url = url
    assert.throws(() => buildCatalog(release, f.bytes, f.manifest, f.files), /INVALID_URL/)
  }
})

test('official pinned parser accepts discovery index without invented npm or Git releases', () => {
  const pin = JSON.parse(readFileSync(new URL('../upstream.json', import.meta.url)))
  const installed = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-plugin-market-index/package.json')))
  assert.equal(installed.version, pin.runtime.version)
  assert.deepEqual(parseMarketIndex(buildOfficialIndex(), 'https://catalog.invalid/plugins/index.json').plugins, [])
})

test('public handler serves explicit metadata only; rejects private names, traversal and mutations', async () => {
  const f = fixture(); const handle = createCatalogHandler(buildCatalog(f.release, f.bytes, f.manifest, f.files))
  const get = (path, options) => handle(new Request(`https://catalog.invalid${path}`, options))
  const response = get('/api/v1/plugins'); assert.equal(response.status, 200)
  assert.equal((await response.json()).plugins.length, 1)
  const etag = response.headers.get('etag')
  assert.equal(get('/api/v1/plugins', { headers: { 'if-none-match': `W/${etag}` } }).status, 304)
  assert.equal(await get('/api/v1/plugins', { method: 'HEAD' }).text(), '')
  assert.equal(get('/api/v1/plugins', { method: 'POST', body: '{}' }).status, 405)
  for (const path of ['/api/v1/plugins/%40joyhouse%2Fdsh-creator', '/api/v1/plugins/%2e%2e%2fsecret', '/api/v1/plugins?includePrivate=true', '/install', '/etc/passwd'])
    assert.equal(get(path).status, 404)
  assert.equal(get(`/api/v1/plugins/${encodeURIComponent(f.release.name)}`).status, 200)
  assert.deepEqual((await get('/plugins/index.json').json()).plugins, [])
})

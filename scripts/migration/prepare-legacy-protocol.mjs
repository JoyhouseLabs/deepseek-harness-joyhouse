// Bundle the reviewed legacy tests without changing the legacy checkout or publishing its sources.
import { readFile, mkdir, copyFile, writeFile, stat } from 'node:fs/promises'
import { resolve, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [sourceArg, outputArg] = process.argv.slice(2)
assert.ok(sourceArg && outputArg, 'Usage: node prepare-legacy-protocol.mjs LEGACY_SOURCE NEW_PRIVATE_OUTPUT')
const source = resolve(sourceArg), output = resolve(outputArg)
assert.equal(await stat(output).then(() => true, () => false), false, 'Output must be new')
const { build, version } = await import(pathToFileURL(join(source, 'node_modules/esbuild/lib/main.js')).href)
const hash = data => createHash('sha256').update(data).digest('hex')
const alias = Object.fromEntries(['contracts', 'life-core', 'text-provider'].map(name =>
  [`@joyhouse/${name}`, join(source, `packages/${name}/src/index.ts`)]))
await mkdir(join(output, 'apps/web/dist/server'), { recursive: true })
await mkdir(join(output, 'apps/web/dist/client'), { recursive: true })
const inputs = new Set()
for (const name of ['web-lifeos', 'web-cloud']) {
  const result = await build({ absWorkingDir: source, entryPoints: [`tests/${name}.test.ts`],
    outfile: join(output, `${name}.test.mjs`), bundle: true, platform: 'node', format: 'esm',
    target: 'node24', alias, external: ['vitest', 'pg-native'], metafile: true,
    banner: { js: "import { createRequire as __m0CreateRequire } from 'node:module'; const require = __m0CreateRequire(import.meta.url);" },
  })
  Object.keys(result.metafile.inputs).forEach(path => inputs.add(path))
}
const worker = await build({ absWorkingDir: source,
  entryPoints: ['packages/life-core/src/database/worker.ts'],
  outfile: join(output, 'apps/web/dist/server/sqlite-worker.cjs'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node24', alias, metafile: true,
})
Object.keys(worker.metafile.inputs).forEach(path => inputs.add(path))
const shellPath = 'apps/web/dist/client/index.html'
await copyFile(join(source, shellPath), join(output, shellPath))
const sourceFiles = []
for (const path of [...inputs].sort()) {
  if (path.includes('node_modules/')) continue
  const absolute = resolve(source, path)
  assert.ok(relative(source, absolute) && !relative(source, absolute).startsWith('..'))
  sourceFiles.push({ path: relative(source, absolute), sha256: hash(await readFile(absolute)) })
}
await writeFile(join(output, 'package.json'), JSON.stringify({ private: true, type: 'module', devDependencies: { vitest: '3.2.7' } }))
const provenance = {
  sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8' }).trim(),
  sourceDirty: Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: source, encoding: 'utf8' }).trim()),
  sourceFiles, sourceManifestSha256: hash(JSON.stringify(sourceFiles)),
  lockSha256: hash(await readFile(join(source, 'pnpm-lock.yaml'))), esbuild: version,
  shellSha256: hash(await readFile(join(source, shellPath))),
  scope: 'current local legacy source; existing built HTML shell; no browser UI qualification',
  expectedTests: 14,
}
await writeFile(join(output, 'provenance.json'), JSON.stringify(provenance, null, 2) + '\n')
console.log(JSON.stringify({ output, sourceFiles: sourceFiles.length, sourceManifestSha256: provenance.sourceManifestSha256 }))

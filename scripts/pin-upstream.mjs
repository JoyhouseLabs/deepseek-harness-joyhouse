import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'

const rootUrl = new URL('../', import.meta.url)
const rootPath = decodeURIComponent(rootUrl.pathname.replace(/\/$/, ''))

function argument(name) {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

function git(args, cwd = rootPath) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
}

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, rootUrl), 'utf8'))
}

async function writeJson(path, value) {
  await writeFile(new URL(path, rootUrl), `${JSON.stringify(value, null, 2)}\n`)
}

const requestedCommit = argument('--commit')
const runtimeVersion = argument('--runtime')

assert.match(requestedCommit ?? '', /^[0-9a-f]{40}$/, 'pass --commit with a full 40-character commit SHA')
assert.match(
  runtimeVersion ?? '',
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
  'pass --runtime with the reviewed DSH artifact version',
)

const metadata = await readJson('upstream.json')
const plugin = await readJson('packages/joyhouse-dsh-workbench/package.json')
const upstreamUrl = new URL(`${metadata.source.path}/`, rootUrl)
const upstreamPath = decodeURIComponent(upstreamUrl.pathname.replace(/\/$/, ''))

assert.equal(git(['status', '--porcelain'], upstreamPath), '', 'refusing to move a dirty upstream submodule')

try {
  git(['cat-file', '-e', `${requestedCommit}^{commit}`], upstreamPath)
} catch {
  throw new Error('target commit is not available locally; fetch it in the upstream submodule first')
}

const canonicalCommit = git(['rev-parse', `${requestedCommit}^{commit}`], upstreamPath)
git(['checkout', '--detach', canonicalCommit], upstreamPath)

const upstreamPackage = await readJson(`${metadata.source.path}/package.json`)
metadata.source.commit = canonicalCommit
metadata.source.version = upstreamPackage.version
metadata.runtime.version = runtimeVersion
metadata.product.plugin = plugin.name
metadata.product.version = plugin.version

const dshPackages = [
  '@deepseek-ai/dsh-client-runtime',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-sidebar',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-invariants',
]

for (const packageName of dshPackages) {
  plugin.peerDependencies[packageName] = runtimeVersion
}

let workspace = await readFile(new URL('pnpm-workspace.yaml', rootUrl), 'utf8')
for (const packageName of dshPackages) {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(^  ['"]?${escaped}['"]?: )[^\\s]+$`, 'm')
  assert.match(workspace, pattern, `catalog entry missing for ${packageName}`)
  workspace = workspace.replace(pattern, `$1${runtimeVersion}`)
}

await writeJson('upstream.json', metadata)
await writeJson('packages/joyhouse-dsh-workbench/package.json', plugin)
await writeFile(new URL('pnpm-workspace.yaml', rootUrl), workspace)

console.log(`pinned source ${metadata.source.version} @ ${canonicalCommit}`)
console.log(`pinned runtime ${metadata.runtime.package}@${runtimeVersion}`)
console.log('next: pnpm install && pnpm check; review the gitlink, metadata, dependency, and lockfile changes together')

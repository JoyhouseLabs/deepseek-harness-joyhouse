import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const packageDir = join(root, 'packages/joyhouse-dsh-workbench')
const resourceDir = join(root, 'apps/desktop/src-tauri/resources/joyhouse')

async function json(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

function runPnpm(args) {
  const pnpmScript = process.env.npm_execpath
  if (pnpmScript) {
    execFileSync(process.execPath, [pnpmScript, ...args], { cwd: root, stdio: 'inherit' })
    return
  }
  execFileSync('corepack', ['pnpm', ...args], { cwd: root, stdio: 'inherit' })
}

const [metadata, plugin, profile] = await Promise.all([
  json(join(root, 'upstream.json')),
  json(join(packageDir, 'package.json')),
  json(join(root, 'integration/profile.manifest.json')),
])

function optionalUrl(environmentName, fallback) {
  const value = process.env[environmentName] ?? fallback
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

const tarballName = `${plugin.name.replace(/^@/, '').replaceAll('/', '-')}-${plugin.version}.tgz`
const temporaryDir = await mkdtemp(join(tmpdir(), 'joyhouse-dsh-workbench-'))

try {
  runPnpm(['--dir', packageDir, 'pack', '--pack-destination', temporaryDir])
  const packedPath = join(temporaryDir, tarballName)
  const packed = await readFile(packedPath)
  const sha256 = createHash('sha256').update(packed).digest('hex')

  const manifest = {
    schemaVersion: 2,
    profile: {
      id: 'joyhouse',
      name: 'JoyHouse',
      package: profile.name,
      bundles: profile.dsh.profile.bundles,
    },
    source: {
      repository: metadata.repository,
      commit: metadata.source.commit,
      version: metadata.source.version,
    },
    runtime: metadata.runtime,
    plugin: {
      package: plugin.name,
      version: plugin.version,
      artifact: basename(packedPath),
      sha256,
    },
    gateway: {
      ...metadata.product.gateway,
      gatewayBaseUrl: optionalUrl(
        'JOYHOUSE_GATEWAY_BASE_URL',
        metadata.product.gateway.gatewayBaseUrl,
      ),
      controlPlaneUrl: optionalUrl(
        'JOYHOUSE_CONTROL_PLANE_URL',
        metadata.product.gateway.controlPlaneUrl,
      ),
    },
  }

  await mkdir(resourceDir, { recursive: true })
  for (const existing of await readdir(resourceDir)) {
    if (/^joyhouse-dsh-workbench-.+\.tgz$/.test(existing) && existing !== tarballName) {
      await rm(join(resourceDir, existing))
    }
  }
  await copyFile(packedPath, join(resourceDir, tarballName))
  await writeFile(
    join(resourceDir, 'product-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )

  console.log(`staged ${tarballName} (${sha256.slice(0, 12)})`)
} finally {
  await rm(temporaryDir, { recursive: true, force: true })
}

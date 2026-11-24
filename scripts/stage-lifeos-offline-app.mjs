import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, cp, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const [app, archives] = process.argv.slice(2)
const targets = { arm64: 'deepseek-harness-pkg-macos-arm64.zip', x64: 'deepseek-harness-pkg-macos-x64.zip' }
if (!app || !archives || process.platform !== 'darwin' || !Object.hasOwn(targets, process.arch)) {
  throw Error('On the target Mac, run: node scripts/stage-lifeos-offline-app.mjs <unsigned .app> <runtime archives directory>')
}

const readJson = async file => JSON.parse(await readFile(file, 'utf8'))
async function digest(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

const contents = resolve(app, 'Contents')
const identifier = execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(contents, 'Info.plist')], { encoding: 'utf8' }).trim()
const product = await readJson(join(root, 'desktop.product.json'))
if (product.edition !== 'life' || identifier !== product.identifier) throw Error('Expected a Joyhouse Life OS application')
const binary = execFileSync('lipo', ['-archs', join(contents, 'MacOS/joyhouse-desktop')], { encoding: 'utf8' }).trim()
if (binary !== (process.arch === 'arm64' ? 'arm64' : 'x86_64')) throw Error('Build the .app for this Mac before staging its runtime')

const resourceDir = join(contents, 'Resources/resources/joyhouse')
const manifestPath = join(resourceDir, 'product-manifest.json')
const [manifest, pins, upstream] = await Promise.all([
  readJson(manifestPath),
  readJson(join(root, 'apps/desktop/src-tauri/runtime-assets.json')),
  readJson(join(root, 'upstream.json')),
])
const harness = targets[process.arch]
const assets = [pins.node.assets[`darwin-${process.arch}`], pins.pnpm, {
  name: harness,
  sha256: upstream.runtime.release.assets[harness]?.replace(/^sha256:/, ''),
}]
if (manifest.runtime.release.assets[harness] !== upstream.runtime.release.assets[harness]) {
  throw Error('Application Harness pin differs from source')
}

const staging = await mkdtemp(join(resourceDir, '.offline-'))
try {
  const runtimeDir = join(staging, 'runtime')
  await mkdir(runtimeDir)
  for (const { name, sha256 } of assets) {
    const destination = join(runtimeDir, name)
    await copyFile(join(archives, name), destination, constants.COPYFILE_FICLONE)
    if (await digest(destination) !== sha256) throw Error(`SHA-256 mismatch for ${name}`)
  }

  const creator = manifest.plugins.find(plugin => plugin.package === '@joyhouse/dsh-creator')
  if (!creator) throw Error('Creator is missing from the Life OS application manifest')
  const artifact = join(resourceDir, creator.artifact)
  if (await digest(artifact) !== creator.sha256) throw Error('Creator archive differs from the application manifest')
  const repacked = await packOfflineCreator(artifact, staging)
  creator.sha256 = await digest(repacked)
  await writeFile(join(staging, 'product-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await rename(runtimeDir, join(resourceDir, 'runtime'))
  await rename(repacked, artifact)
  await rename(join(staging, 'product-manifest.json'), manifestPath)
  console.log(`Staged verified runtime archives and offline Creator dependencies for darwin-${process.arch}`)
} finally {
  await rm(staging, { recursive: true, force: true })
}

async function packOfflineCreator(artifact, staging) {
  execFileSync('tar', ['-xf', artifact, '-C', staging])
  const packageDir = join(staging, 'package')
  const packageFile = join(packageDir, 'package.json')
  const metadata = await readJson(packageFile)
  const creatorDir = join(root, 'packages/joyhouse-dsh-creator')
  const installed = new Map()
  await copyDependencies(creatorDir, metadata, join(packageDir, 'node_modules'), installed)
  execFileSync(process.execPath, ['-e', "require('sharp')({ create: { width: 1, height: 1, channels: 3, background: 'white' } }).png().toBuffer().catch(error => { console.error(error); process.exitCode = 1 })"], { cwd: packageDir })
  metadata.bundledDependencies = Object.keys(metadata.dependencies)
  await writeFile(packageFile, JSON.stringify(metadata))
  const report = execFileSync('npm', ['pack', '--offline', '--ignore-scripts', '--json', '--cache', join(staging, '.npm-cache'), '--pack-destination', staging], { cwd: packageDir, encoding: 'utf8' })
  return join(staging, JSON.parse(report)[0].filename)
}

async function copyDependencies(source, metadata, destination, installed) {
  for (const name of Object.keys({ ...metadata.dependencies, ...metadata.optionalDependencies })) {
    const dependency = await resolveDependency(source, name)
    if (!dependency) {
      if (Object.hasOwn(metadata.optionalDependencies ?? {}, name)) continue
      throw Error(`Missing local dependency ${name}; run pnpm install --frozen-lockfile first`)
    }
    const { path, metadata: child } = dependency
    if (installed.has(name)) {
      if (installed.get(name) !== child.version) throw Error(`Conflicting versions of ${name}`)
      continue
    }
    installed.set(name, child.version)
    await cp(path, join(destination, name), { recursive: true, dereference: true })
    await copyDependencies(path, child, destination, installed)
  }
}

async function resolveDependency(source, name) {
  for (let dir = source; dir === root || dir.startsWith(`${root}/`); dir = dirname(dir)) {
    try {
      const path = await realpath(join(dir, 'node_modules', name))
      return { path, metadata: await readJson(join(path, 'package.json')) }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return null
}

import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'
import { buildCatalog, buildOfficialIndex, knowledgeRelease, verifyArtifact } from './catalog.ts'

const [artifactArg, outputArg] = process.argv.slice(2)
if (!artifactArg || !outputArg || process.argv.length !== 4) throw new Error('Usage: node services/plugin-catalog/build.ts VERIFIED_RELEASE.tgz OUTPUT_DIRECTORY')
const artifact = resolve(artifactArg)
const output = resolve(outputArg)
if (statSync(artifact).size !== knowledgeRelease.artifact.bytes) throw new Error('CATALOG_ARTIFACT_MISMATCH')
const bytes = readFileSync(artifact)
verifyArtifact(knowledgeRelease, bytes)
// Read only; no archive extraction, lifecycle scripts, dependencies or plugin code run.
const manifest = JSON.parse(execFileSync('tar', ['-xOf', artifact, 'package/package.json'], { encoding: 'utf8', maxBuffer: 1024 * 1024 }))
const files = execFileSync('tar', ['-tf', artifact], { encoding: 'utf8', maxBuffer: 1024 * 1024 }).trim().split('\n')
const catalog = buildCatalog(knowledgeRelease, bytes, manifest, files)
const pin = JSON.parse(readFileSync(new URL('../../upstream.json', import.meta.url), 'utf8'))
const officialPackage = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-plugin-market-index/package.json'), 'utf8'))
if (officialPackage.version !== pin.runtime.version) throw new Error('CATALOG_VALIDATOR_VERSION_MISMATCH')
const index = parseMarketIndex(buildOfficialIndex(), 'https://catalog-preview.invalid/plugins/index.json')
mkdirSync(output, { recursive: true })
writeFileSync(resolve(output, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
writeFileSync(resolve(output, 'index.json'), JSON.stringify(index, null, 2) + '\n')
console.log(JSON.stringify({ output, verifiedDownloads: catalog.plugins.length, officialInstallEntries: index.plugins.length, validator: officialPackage.version }))

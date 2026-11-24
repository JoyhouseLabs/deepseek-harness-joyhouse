// Separate optional install artifact; never add it to the managed product profile.
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
const root=resolve(import.meta.dirname,'..'),dir=resolve(root,'packages/joyhouse-dsh-mingli'),out=resolve(root,'dist/plugins')
const pkg=JSON.parse(readFileSync(resolve(dir,'package.json'),'utf8'))
mkdirSync(out,{recursive:true})
execFileSync('corepack',['pnpm','--dir',dir,'pack','--pack-destination',out],{cwd:root,stdio:'inherit'})
const filename=`joyhouse-dsh-mingli-${pkg.version}.tgz`
writeFileSync(resolve(out,filename+'.sha256'),createHash('sha256').update(readFileSync(resolve(out,filename))).digest('hex')+'  '+filename+'\n')
console.log(`Optional plugin archive: ${resolve(out,filename)}`)

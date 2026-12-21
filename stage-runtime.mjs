import { cpSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Stage next to the locked installation. Next's traced node_modules omits
// transitive imports loaded only in the separate OCR worker.
const build = readFileSync('.next/BUILD_ID', 'utf8').trim()
if (!/^[a-zA-Z0-9_-]+$/.test(build)) throw Error('Invalid build identifier')
const dest = join('release-artifacts', 'runtime-' + build)
mkdirSync('release-artifacts', { recursive: true })
mkdirSync(dest)
for (const name of ['server.js', 'package.json', 'src', '.next']) {
  cpSync(join('.next/standalone', name), join(dest, name), { recursive: true })
}
cpSync('.next/static', join(dest, '.next/static'), { recursive: true })
console.log(join(dest, 'server.js'))

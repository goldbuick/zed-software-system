/**
 * Copy vendor/<platform> binaries into resources/bin for electron-builder extraResources.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'

import { MQ_ROOT } from './lib/paths'

const root = MQ_ROOT

function platformkey() {
  const os = process.platform === 'darwin' ? 'darwin' : process.platform
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  return `${os}-${arch}`
}

const plat = platformkey()
const vendordir = path.join(root, 'vendor', plat)
const bindir = path.join(root, 'resources', 'bin')

if (!existsSync(vendordir)) {
  console.error(`missing ${vendordir} -- run yarn fetch-binaries first`)
  process.exit(1)
}

rmSync(bindir, { recursive: true, force: true })
mkdirSync(bindir, { recursive: true })

for (const name of readdirSync(vendordir)) {
  const src = path.join(vendordir, name)
  cpSync(src, path.join(bindir, name), { recursive: false })
}

const nativename = process.platform === 'win32' ? 'mediapipe.exe' : 'mediapipe'
const nativebuild = path.join(root, 'native', 'build')
const nativebin =
  process.platform === 'win32'
    ? path.join(nativebuild, 'Release', nativename)
    : path.join(nativebuild, nativename)
if (!existsSync(nativebin)) {
  console.error(
    `missing ${nativebin} -- build the native core (yarn task run mediapipe:build:desktop)`,
  )
  process.exit(1)
}
cpSync(nativebin, path.join(bindir, nativename))

console.log(`staged ${plat} binaries + native core -> ${bindir}`)

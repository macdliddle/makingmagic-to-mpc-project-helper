import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { zip } from 'zip-a-folder'
import { createStoreManifest } from '../src/storeManifest.mjs'

const root = process.cwd()
const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version
const output = path.join(root, 'web-ext-artifacts', 'store-ready', `v${version}-20261203-r7`)
try {
  await stat(output)
  throw new Error(`Refusing to overwrite existing store artifacts at ${output}`)
} catch (error) {
  if (error?.code !== 'ENOENT') throw error
}

const packages = path.join(output, 'packages')
await mkdir(packages, { recursive: true })

async function prepareExtension(sourceDir, packageName) {
  const staged = path.join(output, packageName)
  await cp(path.join(root, sourceDir), staged, { recursive: true })
  const manifestPath = path.join(staged, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  await writeFile(manifestPath, `${JSON.stringify(createStoreManifest(manifest), null, 2)}\n`)
  const archive = path.join(packages, `makingmagic-to-mpc-project-helper-${version}-${packageName}.zip`)
  await zip(staged, archive)
  return { staged, archive }
}

const chromium = await prepareExtension('dist', 'chromium')
const firefox = await prepareExtension('dist-firefox', 'firefox')

const source = path.join(output, 'source')
await mkdir(source, { recursive: true })
for (const entry of ['README.md', 'LICENSE', 'package.json', 'package-lock.json', 'manifest.json', 'vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'bin', 'docs', 'public', 'src', 'tests']) {
  try {
    const sourcePath = path.join(root, entry)
    const info = await stat(sourcePath)
    if (info.isDirectory()) {
      await cp(sourcePath, path.join(source, entry), { recursive: true, filter: candidate => {
        if (candidate.includes(`${path.sep}node_modules${path.sep}`)) return false
        if (candidate.endsWith(`${path.sep}src${path.sep}types${path.sep}projects${path.sep}validate.js`)) return false
        return true
      } })
    } else {
      await cp(sourcePath, path.join(source, entry))
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}
const sourceArchive = path.join(packages, `makingmagic-to-mpc-project-helper-${version}-source.zip`)
await zip(source, sourceArchive)

const summary = {
  version,
  artifacts: [chromium.archive, firefox.archive, sourceArchive].map(file => path.relative(root, file)),
  storeManifests: [chromium.staged, firefox.staged].map(dir => path.relative(root, path.join(dir, 'manifest.json'))),
}
await writeFile(path.join(output, 'README.json'), `${JSON.stringify(summary, null, 2)}\n`)
console.log(JSON.stringify(summary, null, 2))
